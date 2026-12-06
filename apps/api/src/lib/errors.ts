import type { StandardErrorCode } from '@boardsync/shared';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: StandardErrorCode;
  public readonly exposeMessage: boolean;

  constructor(
    statusCode: number,
    code: StandardErrorCode,
    message: string,
    exposeMessage = true,
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.exposeMessage = exposeMessage;
  }
}

export function badRequest(
  code: StandardErrorCode = 'VALIDATION_ERROR',
  message = 'Invalid request parameters.',
): AppError {
  return new AppError(400, code, message, true);
}

export function unauthorized(
  code: StandardErrorCode = 'UNAUTHORIZED',
  message = 'Authentication required.',
): AppError {
  return new AppError(401, code, message, true);
}

export function forbidden(
  code: StandardErrorCode = 'FORBIDDEN',
  message = 'You do not have permission to perform this action.',
): AppError {
  return new AppError(403, code, message, true);
}

export function notFound(message = 'Resource not found.'): AppError {
  return new AppError(404, 'NOT_FOUND', message, true);
}

export function conflict(
  code: StandardErrorCode = 'VERSION_CONFLICT',
  message = 'Resource conflict detected.',
): AppError {
  return new AppError(409, code, message, true);
}
