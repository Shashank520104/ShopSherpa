const crypto = require('node:crypto');

class AppError extends Error {
  constructor(status, code, message, fields = [], extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.extra = extra;
  }
}

function makeRequestId() {
  return 'req_' + crypto.randomBytes(4).toString('hex');
}

function formatError(err, requestId) {
  if (err instanceof AppError) {
    return {
      status: err.status,
      body: {
        error: {
          code: err.code,
          message: err.message,
          fields: err.fields || [],
          request_id: requestId,
          ...err.extra
        }
      }
    };
  }
  return {
    status: 500,
    body: {
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Unexpected server error',
        fields: [],
        request_id: requestId
      }
    }
  };
}

module.exports = { AppError, makeRequestId, formatError };
