const TestRun = require('../models/TestRun');
const FileUpload = require('../models/FileUpload');
const { HttpError } = require('../utils/httpError');

const getDuplicateRun = async (runId, updates = {}) => {
    if (!runId) throw new HttpError(409, 'DUPLICATE_RUN_UNAVAILABLE', 'The original test run is unavailable');
    const run = Object.keys(updates).length
        ? await TestRun.findOneAndUpdate(
            { _id: runId, deletion_started_at: null },
            { $set: updates },
            { returnDocument: 'after' }
        )
        : await TestRun.findById(runId);
    if (!run || run.deletion_started_at) {
        throw new HttpError(409, 'DUPLICATE_RUN_UNAVAILABLE', 'The original test run is missing or pending deletion');
    }
    return run;
};

const linkUploadToRun = async (fileUpload, run, createdRun) => {
    if (run.deletion_started_at) {
        throw new HttpError(409, 'RUN_DELETION_PENDING', 'Test run deletion is pending');
    }
    await FileUpload.findByIdAndUpdate(fileUpload._id, { run_id: run._id, created_run: createdRun });
    // Register the active upload before checking again so a concurrent deletion
    // either sees the active upload or marks the run before this upload can write cases.
    const currentRun = await TestRun.findById(run._id);
    if (!currentRun || currentRun.deletion_started_at) {
        throw new HttpError(409, 'RUN_DELETION_PENDING', 'Test run is no longer available for upload');
    }
};

module.exports = { getDuplicateRun, linkUploadToRun };
