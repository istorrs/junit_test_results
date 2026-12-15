class HttpError extends Error {
    constructor(statusCode, code, message, options) {
        super(message, options);
        this.statusCode = statusCode;
        this.code = code;
    }
}

const defaults = {
    400: 'BAD_REQUEST',
    404: 'NOT_FOUND',
    409: 'CONFLICT',
    413: 'PAYLOAD_TOO_LARGE',
    422: 'UNPROCESSABLE_CONTENT',
    429: 'RATE_LIMITED'
};

const describeError = error => {
    if (error.code === 'LIMIT_FILE_SIZE' || error.type === 'entity.too.large') {
        return { status: 413, code: 'PAYLOAD_TOO_LARGE', message: 'Request exceeds the configured size limit' };
    }
    if (error.name === 'MulterError') {
        return { status: 400, code: 'INVALID_MULTIPART', message: error.message };
    }
    if (error.type === 'entity.parse.failed') {
        return { status: 400, code: 'INVALID_BODY', message: 'Request body could not be parsed' };
    }
    if (error.name === 'CastError' || error.name === 'BSONError') {
        return { status: 400, code: 'INVALID_ID_OR_VALUE', message: 'An identifier or field value is invalid' };
    }
    if (error.name === 'ValidationError') {
        return { status: 422, code: 'INVALID_RECORD', message: 'One or more record fields are invalid' };
    }
    if (error.code === 11000) {
        return { status: 409, code: 'DUPLICATE_RECORD', message: 'A conflicting record already exists' };
    }
    const status = error.statusCode ?? error.status;
    if (Number.isInteger(status) && status >= 400 && status < 500) {
        return {
            status,
            code: error instanceof HttpError ? error.code : defaults[status] || 'CLIENT_ERROR',
            message: error.message || 'Request could not be processed'
        };
    }
    if (error.name === 'MongoServerSelectionError' || error.name === 'MongooseServerSelectionError' || error.name === 'MongoNetworkError') {
        return { status: 503, code: 'DATABASE_UNAVAILABLE', message: 'Database temporarily unavailable' };
    }
    if (error instanceof HttpError && Number.isInteger(status) && status >= 500 && status <= 599) {
        return { status, code: error.code, message: error.message };
    }
    return { status: 500, code: 'INTERNAL_ERROR', message: 'Internal server error' };
};

module.exports = { HttpError, describeError };
