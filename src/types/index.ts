import { Request } from 'express';

export interface AppError extends Error {
  statusCode: number;
  code?: string;
}

export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
}

export interface CreateInvoiceBody {
  amount: number;
  currency: string;
  merchantId: string;
}

export interface WebhookBody {
  invoiceId: string;
  status: 'paid' | 'failed';
}

export interface InvoiceResponse {
  invoiceId: string;
  amount: number;
  currency: string;
  merchantId: string;
  fee: number;
  amountToReceive: number;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Расширение Request для хранения raw body (используется в verifySignature).
 */
declare global {
  namespace Express {
    interface Request {
      rawBody?: Buffer;
    }
  }
}
