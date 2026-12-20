import crypto from 'node:crypto';
import type { ErrorField } from './types.ts';

export class AppError extends Error {
  status: number;
  code: string;
  fields: ErrorField[];
  extra: Record<string, unknown>;
  extraHeaders?: Record<string, string>;

  constructor(
    status: number,
    code: string,
    message: string,
    fields: ErrorField[] = [],
    extra: Record<string, unknown> = {}
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.extra = extra;
  }
}

export function makeRequestId(): string {
  return 'req_' + crypto.randomBytes(4).toString('hex');
}

export function formatError(err: unknown, requestId: string) {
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
