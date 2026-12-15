require('dotenv').config();
const mongoose = require('mongoose');
const FileUpload = require('../src/models/FileUpload');
const TestRun = require('../src/models/TestRun');
const { rollbackUpload } = require('../src/services/uploadRollback');
const logger = require('../src/utils/logger');

const resume = async () => {
    const [id, option, ...extra] = process.argv.slice(2);
    if (!/^[a-f0-9]{24}$/i.test(id || '') || (option && option !== '--abandoned-processing') || extra.length) {
        throw new Error('Usage: node scripts/resume-upload-cleanup.js UPLOAD_ID [--abandoned-processing]');
    }
    await mongoose.connect(process.env.MONGODB_URI);
    const upload = await FileUpload.findById(id);
    if (!upload || (upload.status !== 'cleanup_pending' && !(upload.status === 'processing' && option))) {
        throw new Error('Upload is not eligible for recovery');
    }

    let runId = upload.run_id;
    let createdRun = upload.created_run;
    if (!runId) {
        const ownedRun = await TestRun.findOne({ file_upload_id: upload._id });
        if (ownedRun) {
            runId = ownedRun._id;
            createdRun = true;
        }
    }
    const errorMessage = upload.error_message || 'Abandoned upload';
    await FileUpload.findByIdAndUpdate(upload._id, {
        status: 'cleanup_pending',
        ...(runId && { run_id: runId }),
        created_run: createdRun,
        error_message: errorMessage
    });
    await rollbackUpload({ fileUploadId: upload._id, runId, createdRun, errorMessage });
    logger.info('Upload cleanup complete', { file_upload_id: id });
};

resume().catch(error => {
    logger.error('Upload cleanup failed', { error: error.message });
    process.exitCode = 1;
}).finally(async () => {
    try {
        await mongoose.disconnect();
    } finally {
        await logger.flush();
    }
});
