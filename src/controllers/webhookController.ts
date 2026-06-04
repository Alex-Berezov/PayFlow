import { Request, Response, NextFunction } from 'express';
import { processWebhook } from '../services/webhookService.js';
import { WebhookBody } from '../types/index.js';

/**
 * POST /webhook — приём статуса оплаты от платёжной системы.
 */
export async function webhookHandler(
  req: Request<{}, {}, WebhookBody>,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { invoiceId, status } = req.body;
    const result = await processWebhook({ invoiceId, status });

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}
