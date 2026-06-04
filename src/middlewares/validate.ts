import { Request, Response, NextFunction } from 'express';

/**
 * Валидация тела запроса на создание invoice.
 *
 * Проверяет:
 * - amount: целое число > 0 (минорные единицы)
 * - currency: непустая строка
 * - merchantId: непустая строка
 */
export function validateCreateInvoice(req: Request, res: Response, next: NextFunction): void {
  const { amount, currency, merchantId } = req.body;
  const errors: string[] = [];

  // amount
  if (amount === undefined || amount === null) {
    errors.push('amount is required');
  } else if (typeof amount !== 'number' || !Number.isInteger(amount)) {
    errors.push('amount must be an integer (minor units, e.g. cents)');
  } else if (amount <= 0) {
    errors.push('amount must be greater than 0');
  }

  // currency
  if (!currency || typeof currency !== 'string') {
    errors.push('currency is required and must be a string');
  } else if (currency.trim().length === 0) {
    errors.push('currency must not be empty');
  }

  // merchantId
  if (!merchantId || typeof merchantId !== 'string') {
    errors.push('merchantId is required and must be a string');
  } else if (merchantId.trim().length === 0) {
    errors.push('merchantId must not be empty');
  }

  if (errors.length > 0) {
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: errors.join('; '),
      },
    });
    return;
  }

  next();
}

/**
 * Валидация тела webhook-запроса.
 */
export function validateWebhook(req: Request, res: Response, next: NextFunction): void {
  const { invoiceId, status } = req.body;
  const errors: string[] = [];

  if (!invoiceId || typeof invoiceId !== 'string') {
    errors.push('invoiceId is required and must be a string');
  }

  if (!status || typeof status !== 'string') {
    errors.push('status is required and must be a string');
  } else if (!['paid', 'failed'].includes(status)) {
    errors.push('status must be "paid" or "failed"');
  }

  if (errors.length > 0) {
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: errors.join('; '),
      },
    });
    return;
  }

  next();
}
