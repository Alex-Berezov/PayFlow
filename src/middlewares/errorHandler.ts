import { Request, Response, NextFunction } from 'express';
import { AppError } from '../types/index.js';

/**
 * Централизованный обработчик ошибок Express.
 *
 * Преобразует ошибки в стандартизированный JSON-ответ:
 * { success: false, error: { code, message } }
 */
export function errorHandler(
  err: Error | AppError,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  const statusCode = (err as AppError).statusCode || 500;
  const code = (err as AppError).code || 'INTERNAL_ERROR';
  const message = err.message || 'An unexpected error occurred';

  // Логируем 500-е ошибки — они неожиданные
  if (statusCode >= 500) {
    console.error('❌ Internal Error:', err);
  }

  res.status(statusCode).json({
    success: false,
    error: {
      code,
      message,
    },
  });
}
