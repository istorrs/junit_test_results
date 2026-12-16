const test = require('node:test');
const assert = require('node:assert/strict');
const { rollbackUpload } = require('../src/services/uploadRollback');

const createDependencies = events => ({
    TestCaseModel: {
        distinct: async () => ['case-1'],
        deleteMany: async query => events.push(['delete-cases', query])
    },
    TestResultModel: {
        deleteMany: async query => events.push(['delete-results', query])
    },
    AllureAttachmentModel: {
        deleteMany: async query => events.push(['delete-attachments', query])
    },
    TestSuiteModel: {
        deleteMany: async query => events.push(['delete-suites', query])
    },
    TestRunModel: {
        deleteOne: async query => events.push(['delete-run', query]),
        findByIdAndUpdate: async (id, stats) => events.push(['update-run', id, stats])
    },
    FileUploadModel: {
        findOne: async () => null,
        findById: async () => null,
        findByIdAndUpdate: async (id, update) => events.push(['fail-upload', id, update])
    },
    calculateStats: async () => ({ total_tests: 4 })
});

test('rollback keeps a newly created run when a second upload already uses it', async () => {
    const events = [];
    const dependencies = createDependencies(events);
    dependencies.FileUploadModel.findOne = async () => ({ _id: 'other-upload' });
    await rollbackUpload({
        fileUploadId: 'failed-upload',
        runId: 'shared-run',
        createdRun: true,
        errorMessage: 'write failed'
    }, dependencies);
    assert.equal(events.some(event => event[0] === 'delete-run'), false);
    assert.deepEqual(events.find(event => event[0] === 'update-run'), [
        'update-run', 'shared-run', { total_tests: 4, file_upload_id: 'other-upload' }
    ]);
    assert.ok(events.some(event => event[0] === 'fail-upload' && event[1] === 'other-upload' && event[2].$set.created_run));
});

test('the successor removes the empty run if its own upload also fails', async () => {
    const events = [];
    const dependencies = createDependencies(events);
    const successor = { _id: 'successor', created_run: false };
    dependencies.FileUploadModel.findOne = async ({ _id }) => _id.$ne === 'creator' ? successor : null;
    dependencies.FileUploadModel.findById = async id => id === successor._id ? successor : null;
    const applyUpdate = dependencies.FileUploadModel.findByIdAndUpdate;
    dependencies.FileUploadModel.findByIdAndUpdate = async (id, update) => {
        if (id === successor._id) Object.assign(successor, update.$set);
        return applyUpdate(id, update);
    };
    await Promise.all([
        rollbackUpload({ fileUploadId: 'creator', runId: 'shared', createdRun: true }, dependencies),
        rollbackUpload({ fileUploadId: 'successor', runId: 'shared', createdRun: false }, dependencies)
    ]);
    assert.equal(events.filter(event => event[0] === 'delete-run').length, 1);
    assert.ok(events.findIndex(event => event[0] === 'delete-run') >
        events.findIndex(event => event[0] === 'fail-upload' && event[1] === 'creator'));
});

test('rollbackUpload deletes only upload-owned records and removes a newly created run', async () => {
    const events = [];
    await rollbackUpload(
        {
            fileUploadId: 'upload-1',
            runId: 'run-1',
            createdRun: true,
            errorMessage: 'parse failed'
        },
        createDependencies(events)
    );

    assert.deepEqual(events.map(event => event[0]), [
        'delete-results',
        'delete-attachments',
        'delete-cases',
        'delete-suites',
        'delete-run',
        'fail-upload'
    ]);
    assert.deepEqual(events[0][1].$or[1], { case_id: { $in: ['case-1'] } });
    assert.deepEqual(events[1][1], { file_upload_id: 'upload-1' });
    assert.equal(events[5][3], undefined);
    assert.equal(events[5][2].$set.status, 'failed');
    assert.equal(events[5][2].$unset.content_hash, '');
});

test('rollbackUpload recalculates a pre-existing merged run', async () => {
    const events = [];
    await rollbackUpload(
        {
            fileUploadId: 'upload-2',
            runId: 'run-2',
            createdRun: false,
            errorMessage: 'write failed'
        },
        createDependencies(events)
    );

    assert.equal(events.some(event => event[0] === 'delete-run'), false);
    assert.deepEqual(events.find(event => event[0] === 'update-run'), [
        'update-run',
        'run-2',
        { total_tests: 4 }
    ]);
});
