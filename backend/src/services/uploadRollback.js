const TestRun = require('../models/TestRun');
const TestSuite = require('../models/TestSuite');
const TestCase = require('../models/TestCase');
const TestResult = require('../models/TestResult');
const FileUpload = require('../models/FileUpload');
const AllureAttachment = require('../models/AllureAttachment');
const { calculateRunStats } = require('./runStats');
const logger = require('../utils/logger');
const runRollbacks = new Map();

const removeUploadRecords = async (
    { fileUploadId, runId, createdRun, errorMessage },
    {
        TestRunModel = TestRun,
        TestSuiteModel = TestSuite,
        TestCaseModel = TestCase,
        TestResultModel = TestResult,
        FileUploadModel = FileUpload,
        AllureAttachmentModel = AllureAttachment,
        calculateStats = calculateRunStats
    } = {}
) => {
    const caseIds = await TestCaseModel.distinct('_id', { file_upload_id: fileUploadId });

    // Clean up legacy rows during the transition; new importers no longer create them.
    await TestResultModel.deleteMany({
        $or: [{ file_upload_id: fileUploadId }, { case_id: { $in: caseIds } }]
    });
    await AllureAttachmentModel.deleteMany({ file_upload_id: fileUploadId });
    await TestCaseModel.deleteMany({ file_upload_id: fileUploadId });
    await TestSuiteModel.deleteMany({ file_upload_id: fileUploadId });

    if (runId) {
        const ownsRun = createdRun || (await FileUploadModel.findById(fileUploadId))?.created_run;
        const otherUpload = ownsRun && await FileUploadModel.findOne({
            _id: { $ne: fileUploadId },
            run_id: runId,
            status: { $in: ['processing', 'completed'] }
        });
        if (ownsRun && !otherUpload) {
            await TestRunModel.deleteOne({ _id: runId });
        } else {
            const stats = await calculateStats(runId);
            if (otherUpload) {
                await FileUploadModel.findByIdAndUpdate(otherUpload._id, { $set: { created_run: true } });
            }
            await TestRunModel.findByIdAndUpdate(
                runId, otherUpload ? { ...stats, file_upload_id: otherUpload._id } : stats
            );
        }
    }

    await FileUploadModel.findByIdAndUpdate(fileUploadId, {
        $set: {
            status: 'failed',
            error_message: errorMessage
        },
        $unset: {
            content_hash: '',
            run_id: ''
        }
    });
};

const rollbackUpload = async (details, dependencies) => {
    if (!details.runId) return removeUploadRecords(details, dependencies);
    const key = String(details.runId);
    // Serialize ownership decisions for concurrent failures on the same run.
    const pending = runRollbacks.get(key) || Promise.resolve();
    const current = pending.catch(() => {}).then(() => removeUploadRecords(details, dependencies));
    runRollbacks.set(key, current);
    try {
        await current;
    } finally {
        if (runRollbacks.get(key) === current) runRollbacks.delete(key);
    }
};

const rollbackFailedUpload = async (details, originalError) => {
    try {
        // Retain the upload's unique hash until all of its records are cleaned up.
        await FileUpload.findByIdAndUpdate(details.fileUploadId, {
            status: 'cleanup_pending',
            error_message: details.errorMessage,
            ...(details.runId && { run_id: details.runId }),
            ...(details.createdRun && { created_run: true })
        });
        await rollbackUpload(details);
    } catch (cleanupError) {
        logger.error('Upload cleanup must be resumed', {
            file_upload_id: details.fileUploadId.toString(),
            run_id: details.runId?.toString(),
            error: cleanupError.message,
            stack: cleanupError.stack,
            original_error: originalError.message
        });
    }
};

module.exports = { rollbackUpload, rollbackFailedUpload };
