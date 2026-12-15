/* global Blob, FormData, fetch */
const assert = require('node:assert/strict');
const test = require('node:test');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const http = require('node:http');
const os = require('node:os');
const fs = require('node:fs');
const filePromises = require('node:fs/promises');
const path = require('node:path');
const express = require('express');

process.env.LOG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dashboard-backend-errors-'));
const { identifyRequest } = require('../src/middleware/requestContext');
const errorHandler = require('../src/middleware/errorHandler');
const { HttpError } = require('../src/utils/httpError');
const logger = require('../src/utils/logger');
const uploadRoutes = require('../src/routes/upload');
const TestRun = require('../src/models/TestRun');
const TestCase = require('../src/models/TestCase');
const TestSuite = require('../src/models/TestSuite');
const TestResult = require('../src/models/TestResult');
const AllureAttachment = require('../src/models/AllureAttachment');
const FileUpload = require('../src/models/FileUpload');

test.after(async () => {
    await logger.flush();
    await filePromises.rm(process.env.LOG_DIR, { recursive: true, force: true });
});

const serve = async (t, app) => {
    const server = http.createServer(app);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    return `http://127.0.0.1:${server.address().port}`;
};

const fixture = async (t, mount) => {
    const app = express();
    app.use(identifyRequest);
    mount(app);
    app.use(errorHandler);
    return serve(t, app);
};

test('unexpected failures redact internals and correlate response and logs', async t => {
    const url = await fixture(t, app => {
        app.get('/error', () => { throw new Error('backend failure details'); });
        app.get('/limit', () => { throw new HttpError(413, 'ARCHIVE_LIMIT', 'Too many entries'); });
    });

    const response = await fetch(url + '/error');
    const id = response.headers.get('x-request-id');
    assert.equal(response.status, 500);
    assert.ok(id);
    assert.deepEqual(await response.json(), {
        success: false, error: 'Internal server error', code: 'INTERNAL_ERROR', request_id: id
    });

    const limit = await fetch(url + '/limit');
    assert.equal(limit.status, 413);
    assert.equal((await limit.json()).error, 'Too many entries');
    await logger.flush();
    assert.ok((await logger.readLogEntries('error')).some(entry => (
        entry.request_id === id && entry.error === 'backend failure details'
    )));
});

test('single and batch upload reject malformed metadata before parsing files', async t => {
    const url = await fixture(t, app => app.use('/upload', uploadRoutes));
    for (const [endpoint, field] of [['/upload', 'file'], ['/upload/batch', 'files']]) {
        const form = new FormData();
        form.append(field, new Blob(['invalid zip']), 'results.zip');
        form.append('ci_metadata', '[broken');
        const response = await fetch(url + endpoint, { method: 'POST', body: form });
        assert.equal(response.status, 400);
        assert.equal((await response.json()).code, 'INVALID_CI_METADATA');
    }
});

test('a batch with zero imports reports failure with per-file codes and statuses', async t => {
    const url = await fixture(t, app => app.use('/upload', uploadRoutes));
    const form = new FormData();
    form.append('files', new Blob(['invalid ZIP']), 'results.zip');
    form.append('files', new Blob(['ordinary text']), 'results.txt');
    form.append('files', new Blob(['<not-junit/>']), 'results.xml');
    const response = await fetch(url + '/upload/batch', { method: 'POST', body: form });
    const body = await response.json();
    assert.equal(response.status, 422);
    assert.equal(body.success, false);
    assert.equal(body.data.successful, 0);
    assert.deepEqual(body.data.results.map(result => [result.status, result.code]), [
        [422, 'INVALID_ALLURE_ARCHIVE'],
        [400, 'UNSUPPORTED_UPLOAD_TYPE'],
        [422, 'INVALID_JUNIT_XML']
    ]);
});

test('run deletion retries finish cleanup after a partial failure', async t => {
    const id = '507f1f77bcf86cd799439011';
    let deleted = false;
    const run = { _id: id };
    let failOnce = true;
    let uploadActive = false;
    t.mock.method(TestRun, 'findOneAndUpdate', async (filter, update) => {
        assert.equal(filter._id, id);
        if (deleted || run.deletion_started_at) return null;
        Object.assign(run, update.$set);
        return run;
    });
    t.mock.method(TestRun, 'findById', async () => deleted ? null : run);
    t.mock.method(TestRun, 'updateOne', async (filter, update) => {
        assert.equal(filter.deletion_claim_id, run.deletion_claim_id);
        for (const key of Object.keys(update.$unset)) delete run[key];
        return { matchedCount: 1 };
    });
    t.mock.method(FileUpload, 'exists', async () => uploadActive);
    for (const model of [TestCase, TestSuite, TestResult, AllureAttachment, FileUpload]) {
        t.mock.method(model, 'deleteMany', async () => {
            assert.ok(run.deletion_started_at);
            assert.equal(run.deletion_claim_id, undefined);
            if (model === TestCase && failOnce) {
                failOnce = false;
                throw new Error('simulated write failure');
            }
        });
    }
    t.mock.method(TestRun, 'findByIdAndDelete', async () => { deleted = true; });
    const url = await fixture(t, app => app.use('/runs', require('../src/routes/runs')));
    const endpoint = url + '/runs/' + id;
    let response = await fetch(endpoint, { method: 'DELETE' });
    assert.equal(response.status, 500);
    assert.equal((await response.json()).code, 'RUN_DELETE_INCOMPLETE');
    assert.equal(deleted, false);
    const startedAt = run.deletion_started_at;
    uploadActive = true;
    response = await fetch(endpoint, { method: 'DELETE' });
    assert.equal(response.status, 409);
    assert.equal(run.deletion_started_at, startedAt);
    uploadActive = false;
    response = await fetch(endpoint, { method: 'DELETE' });
    assert.equal(response.status, 200);
    assert.ok(deleted);
});

test('a rejected deletion releases its claim so the run can accept uploads again', async t => {
    const run = { _id: '507f1f77bcf86cd799439011' };
    t.mock.method(TestRun, 'findOneAndUpdate', async (filter, update) => {
        assert.equal(filter._id, run._id);
        Object.assign(run, update.$set);
        return run;
    });
    t.mock.method(FileUpload, 'exists', async () => true);
    t.mock.method(TestRun, 'updateOne', async (filter, update) => {
        assert.equal(filter.deletion_claim_id, run.deletion_claim_id);
        assert.ok(run.deletion_claim_id);
        for (const key of Object.keys(update.$unset)) delete run[key];
        return { matchedCount: 1 };
    });
    t.mock.method(TestRun, 'findById', async () => run);
    const removeCases = t.mock.method(TestCase, 'deleteMany', async () => {});
    const url = await fixture(t, app => app.use('/runs', require('../src/routes/runs')));
    const response = await fetch(url + '/runs/' + run._id, { method: 'DELETE' });
    assert.equal(response.status, 409);
    assert.equal((await response.json()).code, 'RUN_UPLOAD_INCOMPLETE');
    assert.equal(removeCases.mock.callCount(), 0);
    const { getDuplicateRun } = require('../src/services/runWrites');
    assert.deepEqual(await getDuplicateRun(run._id), { _id: run._id });
});

test('file log failure is contained and later file logging recovers', async t => {
    const append = filePromises.appendFile;
    const badWrite = t.mock.method(filePromises, 'appendFile', async () => {
        throw new Error('simulated disk failure');
    });
    const stdout = t.mock.method(console, 'log', () => {});
    const stderr = t.mock.method(console, 'error', () => {});
    logger.info('Console entry preserved');
    await logger.flush();
    assert.ok(stdout.mock.calls.some(call => call.arguments[0].includes('Console entry preserved')));
    assert.ok(stderr.mock.calls.some(call => call.arguments[0].includes('simulated disk failure')));
    badWrite.mock.restore();
    assert.equal(filePromises.appendFile, append);
    logger.info('File logging recovered');
    await logger.flush();
    assert.ok((await logger.readLogEntries('info')).some(entry => entry.message === 'File logging recovered'));
});

test('overlapping PM2 worker generations rotate independently and the log API reads both', async t => {
    const runWorker = promisify(execFile);
    const script = `
        const fs = require('node:fs/promises');
        const path = require('node:path');
        const logger = require(${JSON.stringify(require.resolve('../src/utils/logger'))});
        const name = process.argv[1];
        (async () => {
            logger.info(name + ' before rotation');
            await logger.flush();
            await fs.truncate(path.join(process.env.LOG_DIR, \`info.pm2-0-\${process.pid}.log\`), 5 * 1024 * 1024);
            logger.info(name + ' after rotation');
            await logger.flush();
        })().catch(error => {
            console.error(error);
            process.exitCode = 1;
        });
    `;
    await Promise.all(['First worker', 'Second worker'].map(name => (
        runWorker(process.execPath, ['-e', script, name], {
            env: { ...process.env, NODE_APP_INSTANCE: '0', LOG_LEVEL: 'info' }
        })
    )));
    const url = await fixture(t, app => app.use('/logs', require('../src/routes/logs')));
    const response = await fetch(url + '/logs?level=info');
    assert.equal(response.status, 200);
    const { data } = await response.json();
    assert.deepEqual(data.logs.map(entry => entry.message).filter(message => message.includes('rotation')).sort(), [
        'First worker after rotation',
        'First worker before rotation',
        'Second worker after rotation',
        'Second worker before rotation'
    ]);
});

test('liveness succeeds and readiness fails without a database', async t => {
    const url = await serve(t, require('../src/server'));
    assert.equal((await fetch(url + '/health')).status, 200);
    const ready = await fetch(url + '/ready');
    assert.equal(ready.status, 503);
    assert.equal((await ready.json()).code, 'NOT_READY');
});
