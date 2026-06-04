import { Request, Response, NextFunction } from 'express';
import { createInvoice, getInvoiceById } from '../services/invoiceService.js';
import { CreateInvoiceBody } from '../types/index.js';

/**
 * POST /invoice — создание нового счёта.
 */
export async function createInvoiceHandler(
  req: Request<{}, {}, CreateInvoiceBody>,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { amount, currency, merchantId } = req.body;
    const result = await createInvoice({ amount, currency, merchantId });

    res.status(201).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /invoice/:id — получение статуса счёта.
 */
export async function getInvoiceHandler(
  req: Request<{ id: string }>,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const invoice = await getInvoiceById(req.params.id);

    res.status(200).json({
      success: true,
      data: {
        invoiceId: invoice.invoiceId,
        amount: invoice.amount,
        currency: invoice.currency,
        merchantId: invoice.merchantId,
        feePercent: invoice.feePercent,
        fee: invoice.fee,
        amountToReceive: invoice.amountToReceive,
        status: invoice.status,
        createdAt: invoice.createdAt,
        updatedAt: invoice.updatedAt,
      },
    });
  } catch (error) {
    next(error);
  }
}
