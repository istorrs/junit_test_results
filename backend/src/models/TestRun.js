const mongoose = require('mongoose');

const testRunSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            index: true
        },
        timestamp: {
            type: Date,
            required: true,
            default: Date.now,
            index: true
        },
        time: {
            type: Number,
            default: 0
        },
        total_tests: {
            type: Number,
            default: 0
        },
        passed: {
            type: Number,
            default: 0
        },
        failed: {
            type: Number,
            default: 0
        },
        errors: {
            type: Number,
            default: 0
        },
        skipped: {
            type: Number,
            default: 0
        },
        content_hash: {
            type: String,
            unique: true,
            sparse: true
        },
        file_upload_id: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'FileUpload'
        },
        deletion_started_at: Date,
        deletion_claim_id: String,
        source: {
            type: String,
            enum: ['manual_upload', 'ci_cd', 'api'],
            default: 'api'
        },
        result_formats: [
            {
                type: String,
                enum: ['junit', 'allure']
            }
        ],
        allure_metadata: {
            type: mongoose.Schema.Types.Mixed,
            default: undefined
        },
        ci_metadata: {
            job_name: {
                type: String,
                index: true // Index for filtering by project
            },
            build_number: {
                type: Number,
                index: true // Index for test run identification
            },
            build_time: {
                type: Date,
                index: true
            },
            // Legacy fields for other CI systems
            provider: String,
            build_id: String,
            commit_sha: String,
            branch: String,
            repository: String,
            build_url: String
        },
        // Tier 2: Release tracking
        release_tag: {
            type: String,
            index: true,
            sparse: true // Only index if present
        },
        release_version: {
            type: String,
            index: true,
            sparse: true
        },
        baseline: {
            type: Boolean,
            default: false
        },
        comparison_tags: [
            {
                type: String
            }
        ],
        // JUnit XML properties - free-form metadata
        properties: {
            type: mongoose.Schema.Types.Mixed,
            default: {}
        }
    },
    {
        timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
        toJSON: {
            virtuals: true,
            transform: (doc, ret) => {
                ret.id = ret._id.toString();
                delete ret._id;
                delete ret.__v;
                return ret;
            }
        },
        toObject: { virtuals: true }
    }
);

// Compound index for unique test run identification
testRunSchema.index(
    { 'ci_metadata.job_name': 1, 'ci_metadata.build_number': 1, 'ci_metadata.build_time': 1 },
    { unique: true, sparse: true }
);

// Index for filtering by project (job_name)
testRunSchema.index({ 'ci_metadata.job_name': 1, timestamp: -1 });

module.exports = mongoose.model('TestRun', testRunSchema);
