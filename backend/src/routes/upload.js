const express = require('express');
const router = express.Router();
const multer = require('multer');
const { parseJUnitXML } = require('../services/junitParser');
const { importAllureArchive } = require('../services/allureImporter');
const { detectFlakyTests } = require('../services/flakyDetector');
const { HttpError, describeError } = require('../utils/httpError');
const logger = require('../utils/logger');

const maxFiles = parseInt(process.env.MAX_FILES) || 20;
const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: parseInt(process.env.MAX_FILE_SIZE) || 52428800,
        files: maxFiles
    }
});

const readUploadOptions = req => {
    const { ci_metadata: rawMetadata, release_tag: tag, release_version: version } = req.body;
    let ciMetadata = null;
    if (rawMetadata !== undefined) {
        try {
            ciMetadata = typeof rawMetadata === 'string' ? JSON.parse(rawMetadata) : rawMetadata;
        } catch {
            throw new HttpError(400, 'INVALID_CI_METADATA', 'ci_metadata must be a valid JSON object');
        }
        if (!ciMetadata || typeof ciMetadata !== 'object' || Array.isArray(ciMetadata)) {
            throw new HttpError(400, 'INVALID_CI_METADATA', 'ci_metadata must be a valid JSON object');
        }
        for (const key of ['job_name', 'provider', 'repository', 'build_id', 'commit_sha', 'branch', 'build_url']) {
            const value = ciMetadata[key];
            if (value !== undefined && value !== null && typeof value !== 'string' && !(key === 'build_id' && Number.isSafeInteger(value))) {
                throw new HttpError(400, 'INVALID_CI_METADATA', `ci_metadata.${key} must be a scalar label`);
            }
        }
        const build = ciMetadata.build_number;
        if (build !== undefined && build !== null && build !== '' && (
            !['string', 'number'].includes(typeof build) ||
            !/^\d+$/.test(String(build)) ||
            !Number.isSafeInteger(Number(build))
        )) {
            throw new HttpError(400, 'INVALID_CI_METADATA', 'ci_metadata.build_number must be a nonnegative integer');
        }
        const time = ciMetadata.build_time;
        if (time !== undefined && time !== null && time !== '' && (typeof time !== 'string' || Number.isNaN(Date.parse(time)))) {
            throw new HttpError(400, 'INVALID_CI_METADATA', 'ci_metadata.build_time must be a valid timestamp');
        }
    }
    if ([tag, version].some(value => value !== undefined && typeof value !== 'string')) {
        throw new HttpError(400, 'INVALID_RELEASE_METADATA', 'Release tag and version must be text');
    }
    return {
        ciMetadata,
        releaseMetadata: { release_tag: tag || null, release_version: version || null },
        uploaderInfo: { ip: req.ip, user_agent: req.headers['user-agent'], source: ciMetadata?.provider || 'api' }
    };
};

const importFile = async (file, options, requestedFormat) => {
    const filename = file.originalname;
    if (!/\.(xml|zip)$/i.test(filename)) {
        throw new HttpError(400, 'UNSUPPORTED_UPLOAD_TYPE', 'Only JUnit XML and Allure ZIP files are allowed');
    }
    const inferredFormat = filename.toLowerCase().endsWith('.zip') ? 'allure' : 'junit';
    if (requestedFormat !== undefined && !['junit', 'allure'].includes(requestedFormat)) {
        throw new HttpError(400, 'INVALID_UPLOAD_FORMAT', 'format must be junit or allure');
    }
    const { ciMetadata, uploaderInfo, releaseMetadata } = options;
    const result = (requestedFormat || inferredFormat) === 'allure'
        ? await importAllureArchive(file.buffer, filename, ciMetadata, uploaderInfo, releaseMetadata)
        : await parseJUnitXML(file.buffer.toString('utf-8'), filename, ciMetadata, uploaderInfo, releaseMetadata);
    if (!result.success) {
        throw new HttpError(409, 'UPLOAD_CONFLICT', result.error || result.message || 'Upload conflicts with existing results');
    }
    if (!result.duplicate) {
        detectFlakyTests(result.run_id).catch(error => {
            logger.error('Flaky test detection failed', { error: error.message, run_id: result.run_id });
        });
    }
    return result;
};

router.post('/', upload.single('file'), async (req, res, next) => {
    try {
        if (!req.file) throw new HttpError(400, 'MISSING_UPLOAD', 'No file uploaded');
        const rawFormat = req.body.format;
        const format = typeof rawFormat === 'string' ? rawFormat.toLowerCase() || undefined : rawFormat;
        const result = await importFile(req.file, readUploadOptions(req), format);
        res.status(201).json({
            success: true,
            data: { run_id: result.run_id, file_upload_id: result.file_upload_id, stats: result.stats }
        });
    } catch (error) {
        next(error);
    }
});

router.post('/batch', upload.array('files', maxFiles), async (req, res, next) => {
    try {
        if (!req.files?.length) throw new HttpError(400, 'MISSING_UPLOAD', 'No files uploaded');
        const options = readUploadOptions(req);
        const results = [];
        for (const file of req.files) {
            try {
                results.push({ filename: file.originalname, ...await importFile(file, options) });
            } catch (error) {
                const { status, code, message } = describeError(error);
                logger[status >= 500 ? 'error' : 'warn']('Batch file rejected', {
                    error: error.message,
                    ...(status >= 500 && { stack: error.stack }),
                    filename: file.originalname,
                    status,
                    code
                });
                results.push({ filename: file.originalname, success: false, error: message, code, status });
            }
        }
        const successful = results.filter(result => result.success).length;
        const failed = results.length - successful;
        const statuses = new Set(results.map(result => result.status));
        const status = successful
            ? failed ? 207 : 201
            : statuses.size === 1 ? results[0].status
                : results.some(result => result.status >= 500) ? 500 : 422;
        res.status(status).json({
            success: successful > 0,
            ...(!successful && { error: 'No files were imported', code: 'BATCH_UPLOAD_FAILED' }),
            request_id: req.requestId,
            data: { total_files: results.length, successful, failed, results }
        });
    } catch (error) {
        next(error);
    }
});

module.exports = router;
