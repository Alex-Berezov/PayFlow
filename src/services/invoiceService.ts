import crypto from 'crypto';
import Decimal from 'decimal.js';
import { Invoice, IInvoice } from '../models/Invoice.js';
import { Merchant } from '../models/Merchant.js';
import { AppError } from '../types/index.js';

interface FeeCalculation {
  fee: number;
  amountToReceive: number;
}

/**
 * Рассчитывает комиссию и сумму к зачислению.
 *
 * Все суммы — в минорных единицах (центы/копейки).
 * Используется Decimal.js для точных вычислений.
 * Комиссия округляется вверх (ceil) — в пользу платформы.
 */
export function calculateFee(amount: number, feePercent: number): FeeCalculation {
  const decimalAmount = new Decimal(amount);
  const decimalFeePercent = new Decimal(feePercent);

  // fee = ceil(amount * feePercent / 100)
  const fee = decimalAmount
    .mul(decimalFeePercent)
    .div(100)
    .ceil()
    .toNumber();

  const amountToReceive = decimalAmount.minus(fee).toNumber();

  return { fee, amountToReceive };
}

interface CreateInvoiceParams {
  amount: number;
  currency: string;
  merchantId: string;
}

interface CreateInvoiceResult {
  invoiceId: string;
  amount: number;
  currency: string;
  merchantId: string;
  feePercent: number;
  fee: number;
  amountToReceive: number;
  status: string;
}

/**
 * Создаёт новый счёт (invoice).
 *
 * 1. Находит мерчанта и получает feePercent
 * 2. Рассчитывает комиссию
 * 3. Сохраняет в MongoDB со статусом pending
 */
export async function createInvoice(params: CreateInvoiceParams): Promise<CreateInvoiceResult> {
  const { amount, currency, merchantId } = params;

  // Найти мерчанта
  const merchant = await Merchant.findOne({ merchantId });
  if (!merchant) {
    const error = new Error(`Merchant "${merchantId}" not found`) as AppError;
    error.statusCode = 404;
    error.code = 'MERCHANT_NOT_FOUND';
    throw error;
  }

  // Рассчитать комиссию
  const { fee, amountToReceive } = calculateFee(amount, merchant.feePercent);

  // Валидация: сумма к зачислению не может быть отрицательной
  if (amountToReceive < 0) {
    const error = new Error('Fee exceeds invoice amount') as AppError;
    error.statusCode = 400;
    error.code = 'FEE_EXCEEDS_AMOUNT';
    throw error;
  }

  // Создать invoice
  const invoiceId = crypto.randomUUID();
  const invoice = await Invoice.create({
    invoiceId,
    amount,
    currency: currency.toUpperCase(),
    merchantId,
    feePercent: merchant.feePercent,
    fee,
    amountToReceive,
    status: 'pending',
  });

  return {
    invoiceId: invoice.invoiceId,
    amount: invoice.amount,
    currency: invoice.currency,
    merchantId: invoice.merchantId,
    feePercent: invoice.feePercent,
    fee: invoice.fee,
    amountToReceive: invoice.amountToReceive,
    status: invoice.status,
  };
}

/**
 * Получает счёт по invoiceId.
 */
export async function getInvoiceById(invoiceId: string): Promise<IInvoice> {
  const invoice = await Invoice.findOne({ invoiceId });
  if (!invoice) {
    const error = new Error(`Invoice "${invoiceId}" not found`) as AppError;
    error.statusCode = 404;
    error.code = 'INVOICE_NOT_FOUND';
    throw error;
  }
  return invoice;
}
