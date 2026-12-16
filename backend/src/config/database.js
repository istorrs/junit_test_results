const mongoose = require('mongoose');
const logger = require('../utils/logger');

const connectDB = async () => {
    try {
        const conn = await mongoose.connect(process.env.MONGODB_URI, {
            maxPoolSize: 10,
            serverSelectionTimeoutMS: 5000,
            socketTimeoutMS: 45000
        });

        logger.info('MongoDB connected', { host: conn.connection.host });

        // Create indexes on startup
        await createIndexes();

        return conn;
    } catch (error) {
        throw error;
    }
};

const createIndexes = async () => {
    try {
        const db = mongoose.connection.db;

        // test_runs indexes
        await db.collection('testruns').createIndex({ timestamp: -1 });
        await db.collection('testruns').createIndex({ content_hash: 1 }, { unique: true, sparse: true });
        await db.collection('testruns').createIndex({ 'ci_metadata.build_id': 1 });
        await db.collection('testruns').createIndex({ 'ci_metadata.commit_sha': 1 });
        await db.collection('testruns').createIndex({ 'ci_metadata.branch': 1 });
        await db.collection('testruns').createIndex({ 'ci_metadata.job_name': 1, timestamp: -1 });
        await db.collection('testruns').createIndex({ 'ci_metadata.job_name': 1, created_at: 1 });

        // test_suites indexes
        await db.collection('testsuites').createIndex({ run_id: 1 });
        await db.collection('testsuites').createIndex({ timestamp: -1 });

        // test_cases indexes
        await db.collection('testcases').createIndex({ run_id: 1 });
        await db.collection('testcases').createIndex({ suite_id: 1 });
        await db.collection('testcases').createIndex({ status: 1 });
        await db.collection('testcases').createIndex({ timestamp: -1 });
        await db.collection('testcases').createIndex({ name: 1, class_name: 1 });
        await db.collection('testcases').createIndex({ is_flaky: 1 });
        await db.collection('testcases').createIndex({ run_id: 1, is_flaky: 1 });

        // Replace the legacy text index, which used the removed `classname` field.
        // MongoDB permits only one text index per collection, so leaving it in place
        // prevents this and every subsequent startup index from being created.
        const caseIndexes = await db.collection('testcases').indexes();
        const legacyTextIndex = caseIndexes.find(
            index => index.weights?.classname && !index.weights?.class_name
        );
        if (legacyTextIndex) {
            await db.collection('testcases').dropIndex(legacyTextIndex.name);
        }
        await db.collection('testcases').createIndex({ name: 'text', class_name: 'text' });

        // Legacy test_results indexes remain until the consolidation migration
        // has been verified and the collection is retired.
        await db.collection('testresults').createIndex({ case_id: 1 });
        await db.collection('testresults').createIndex({ run_id: 1 });
        await db.collection('testresults').createIndex({ file_upload_id: 1 });
        await db.collection('testresults').createIndex({ timestamp: -1 });

        // file_uploads indexes
        await db.collection('fileuploads').createIndex({ content_hash: 1 }, { unique: true, sparse: true });
        await db.collection('fileuploads').createIndex({ upload_timestamp: -1 });
        await db.collection('fileuploads').createIndex({ run_id: 1, status: 1 });

        logger.info('Database indexes created');
    } catch (error) {
        logger.error('Database index creation failed', { error: error.message });
    }
};

module.exports = { connectDB };
