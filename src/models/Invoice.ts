import mongoose, { Schema, Document } from 'mongoose';

export interface IInvoice extends Document {
  invoiceId: string;
  /** Сумма счёта в минорных единицах (копейки/центы) */
  amount: number;
  /** Валюта (ISO 4217, e.g. "USD", "RUB") */
  currency: string;
  /** ID мерчанта */
  merchantId: string;
  /** Процент комиссии на момент создания счёта */
  feePercent: number;
  /** Рассчитанная комиссия в минорных единицах */
  fee: number;
  /** Сумма к зачислению мерчанту в минорных единицах */
  amountToReceive: number;
  /** Текущий статус счёта */
  status: 'pending' | 'paid' | 'failed';
  createdAt: Date;
  updatedAt: Date;
}

const invoiceSchema = new Schema<IInvoice>(
  {
    invoiceId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 1,
    },
    currency: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    },
    merchantId: {
      type: String,
      required: true,
      index: true,
    },
    feePercent: {
      type: Number,
      required: true,
      min: 0,
    },
    fee: {
      type: Number,
      required: true,
      min: 0,
    },
    amountToReceive: {
      type: Number,
      required: true,
      min: 0,
    },
    status: {
      type: String,
      required: true,
      enum: ['pending', 'paid', 'failed'],
      default: 'pending',
    },
  },
  {
    timestamps: true,
  }
);

export const Invoice = mongoose.model<IInvoice>('Invoice', invoiceSchema);
