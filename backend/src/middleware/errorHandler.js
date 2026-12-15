const logger = require('../utils/logger');
const { describeError } = require('../utils/httpError');

const errorHandler = (err, req, res, next) => {
    if (res.headersSent) return next(err);
    const { status, code, message } = describeError(err);
    logger[status >= 500 ? 'error' : 'warn']('Request failed', {
        error: err.message,
        ...(status >= 500 && { stack: err.stack, cause: err.cause?.message }),
        request_id: req.requestId,
        code,
        status,
        path: req.path,
        method: req.method
    });

    return res.status(status).json({
        success: false,
        error: message,
        code,
        request_id: req.requestId
    });
};

module.exports = errorHandler;
