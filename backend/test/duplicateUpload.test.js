const test = require('node:test');
const assert = require('node:assert/strict');
const { ZipFile } = require('yazl');
const FileUpload = require('../src/models/FileUpload');
const TestRun = require('../src/models/TestRun');
const { parseJUnitXML } = require('../src/services/junitParser');
const { importAllureArchive } = require('../src/services/allureImporter');

const archive = async () => {
    const zip = new ZipFile();
    zip.addBuffer(Buffer.from(JSON.stringify({
        uuid: 'demo', name: 'Example', status: 'passed'
    })), 'demo-result.json');
    zip.end();
    const chunks = [];
    for await (const chunk of zip.outputStream) chunks.push(chunk);
    return Buffer.concat(chunks);
};

test('JUnit and Allure duplicates reject missing or pending-deletion runs', async t => {
    const runId = '507f1f77bcf86cd799439011';
    const upload = { run_id: runId, _id: '507f1f77bcf86cd799439012' };
    const zip = await archive();
    const xml = '<testsuite name="demo"><testcase name="example"/></testsuite>';
    let run = { _id: runId, deletion_started_at: new Date() };
    t.mock.method(FileUpload, 'findOne', async () => upload);
    t.mock.method(TestRun, 'findById', async () => run);
    t.mock.method(TestRun, 'findOneAndUpdate', async (filter, update) => {
        assert.deepEqual(filter, { _id: runId, deletion_started_at: null });
        assert.ok(update.$set.allure_metadata || update.$set.release_tag);
        return run?.deletion_started_at ? null : run;
    });
    const conflict = { statusCode: 409, code: 'DUPLICATE_RUN_UNAVAILABLE' };
    for (const unavailable of [run, null]) {
        run = unavailable;
        await assert.rejects(parseJUnitXML(xml, 'demo.xml'), conflict);
        await assert.rejects(parseJUnitXML(xml, 'demo.xml', null, {}, { release_tag: 'demo' }), conflict);
        await assert.rejects(importAllureArchive(zip, 'demo.zip'), conflict);
    }
    run = { _id: runId, total_tests: 1, passed: 1 };
    assert.equal((await parseJUnitXML(xml, 'demo.xml')).duplicate, true);
    assert.equal((await importAllureArchive(zip, 'demo.zip')).duplicate, true);
});
