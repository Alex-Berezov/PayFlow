import { Invoice } from '../models/Invoice.js';
import { AppError } from '../types/index.js';

interface ProcessWebhookParams {
  invoiceId: string;
  status: 'paid' | 'failed';
}

interface ProcessWebhookResult {
  invoiceId: string;
  previousStatus: string;
  currentStatus: string;
  updated: boolean;
}

/**
 * Обрабатывает webhook от платёжной системы.
 *
 * Идемпотентность обеспечивается атомарным обновлением:
 * - findOneAndUpdate с фильтром { invoiceId, status: 'pending' }
 * - Только один запрос сможет обновить статус с 'pending' на 'paid'/'failed'
 * - Повторные запросы найдут invoice уже в финальном статусе и не изменят его
 *
 * Это гарантирует, что зачисление произойдёт ровно один раз,
 * даже при конкурентных webhook-запросах.
 */
export async function processWebhook(params: ProcessWebhookParams): Promise<ProcessWebhookResult> {
  const { invoiceId, status } = params;

  // Сначала проверим, существует ли invoice
  const existingInvoice = await Invoice.findOne({ invoiceId });
  if (!existingInvoice) {
    const error = new Error(`Invoice "${invoiceId}" not found`) as AppError;
    error.statusCode = 404;
    error.code = 'INVOICE_NOT_FOUND';
    throw error;
  }

  // Если invoice уже в финальном статусе — идемпотентный ответ
  if (existingInvoice.status !== 'pending') {
    return {
      invoiceId,
      previousStatus: existingInvoice.status,
      currentStatus: existingInvoice.status,
      updated: false,
    };
  }

  // Атомарное обновление: только если текущий статус — pending
  const updatedInvoice = await Invoice.findOneAndUpdate(
    { invoiceId, status: 'pending' },
    { status },
    { returnDocument: 'after' }
  );

  // Если обновление не удалось — конкурентный запрос уже обновил статус
  if (!updatedInvoice) {
    const currentInvoice = await Invoice.findOne({ invoiceId });
    return {
      invoiceId,
      previousStatus: currentInvoice?.status || 'unknown',
      currentStatus: currentInvoice?.status || 'unknown',
      updated: false,
    };
  }

  return {
    invoiceId,
    previousStatus: 'pending',
    currentStatus: updatedInvoice.status,
    updated: true,
  };
}
