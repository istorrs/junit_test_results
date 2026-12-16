require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
const mongoose = require('mongoose');
const { connectDB } = require('./config/database');
const errorHandler = require('./middleware/errorHandler');
const { identifyRequest } = require('./middleware/requestContext');
const { HttpError } = require('./utils/httpError');
const logger = require('./utils/logger');

// Import routes
const uploadRoutes = require('./routes/upload');
const runsRoutes = require('./routes/runs');
const casesRoutes = require('./routes/cases');
const statsRoutes = require('./routes/stats');
const analysisRoutes = require('./routes/analysis');
const analyticsRoutes = require('./routes/analytics');
const releasesRoutes = require('./routes/releases');
const comparisonRoutes = require('./routes/comparison');
const performanceRoutes = require('./routes/performance');
const logsRoutes = require('./routes/logs');
const attachmentRoutes = require('./routes/attachments');

// Initialize express app
const app = express();

let draining = false;

// Middleware
app.use(identifyRequest);
app.use(morgan((tokens, req, res) => JSON.stringify({
    request_id: req.requestId,
    method: req.method,
    path: req.originalUrl.split('?')[0],
    status: Number(tokens.status(req, res)) || null,
    duration_ms: Number(tokens['response-time'](req, res)) || null
}), {
    stream: { write: line => logger.info('HTTP request', JSON.parse(line)) }
}));
app.use(helmet());
app.use(compression());
app.use(
    cors({
        origin: (process.env.ALLOWED_ORIGINS || '').split(',').map(origin => origin.trim()).filter(Boolean),
        credentials: true
    })
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Liveness is independent of the database.
app.get('/health', (req, res) => {
    res.json({
        success: true,
        message: 'JUnit Test Results API is running',
        timestamp: new Date().toISOString()
    });
});

app.get('/ready', async (req, res, next) => {
    try {
        if (draining || mongoose.connection.readyState !== 1) {
            throw new HttpError(503, 'NOT_READY', 'Backend is not ready to serve requests');
        }
        await mongoose.connection.db.command({ ping: 1 }, { timeoutMS: 1000 });
        res.json({ success: true, message: 'Backend is ready' });
    } catch (error) {
        next(error instanceof HttpError ? error : new HttpError(
            503, 'DATABASE_UNAVAILABLE', 'Database temporarily unavailable', { cause: error }
        ));
    }
});

app.use('/api/v1/logs', logsRoutes);

app.use('/api', (req, res, next) => {
    if (draining || mongoose.connection.readyState !== 1) {
        return next(new HttpError(503, 'NOT_READY', 'Backend is not ready to serve requests'));
    }
    next();
});

// API routes
app.use('/api/v1/upload', uploadRoutes);
app.use('/api/v1/runs', runsRoutes);
app.use('/api/v1/cases', casesRoutes);
app.use('/api/v1/stats', statsRoutes);
app.use('/api/v1/analysis', analysisRoutes);
app.use('/api/v1/analytics', analyticsRoutes);
app.use('/api/v1/attachments', attachmentRoutes);
// Tier 2 routes
app.use('/api/v1/releases', releasesRoutes);
app.use('/api/v1/comparison', comparisonRoutes);
app.use('/api/v1/performance', performanceRoutes);

// 404 handler
app.use((req, res, next) => next(new HttpError(404, 'NOT_FOUND', 'Endpoint not found')));

// Error handler
app.use(errorHandler);

// Start server
const PORT = process.env.PORT || 5000;
const HOST = process.env.HOST || '0.0.0.0';

const start = async () => {
    await connectDB();
    const server = app.listen(PORT, HOST, () => {
        logger.info('HTTP server listening', { port: PORT, host: HOST });
    });
    server.once('error', async error => {
        logger.error('HTTP server failed', { error: error.message });
        await mongoose.disconnect();
        await logger.flush();
        process.exitCode = 1;
    });

    const shutdown = signal => {
        if (draining) return;
        draining = true;
        logger.info('Draining HTTP requests', { signal });
        const deadline = setTimeout(() => {
            logger.error('Graceful shutdown timed out', { signal });
            process.exit(1);
        }, 30000);
        deadline.unref();

        server.close(async error => {
            try {
                if (error) throw error;
                await mongoose.disconnect();
                logger.info('Backend shutdown complete');
            } catch (closeError) {
                process.exitCode = 1;
                logger.error('Backend shutdown failed', { error: closeError.message });
            } finally {
                await logger.flush();
                clearTimeout(deadline);
            }
        });
    };
    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
};

if (require.main === module) {
    start().catch(async error => {
        logger.error('Backend startup failed', { error: error.message });
        await logger.flush();
        process.exit(1);
    });
}

module.exports = app;
