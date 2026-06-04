import express, { Request, Response, NextFunction } from 'express';
import invoiceRoutes from './routes/invoiceRoutes.js';
import webhookRoutes from './routes/webhookRoutes.js';
import { errorHandler } from './middlewares/errorHandler.js';

const app = express();

/**
 * Middleware для сохранения raw body (нужно для проверки HMAC-подписи).
 * Raw body сохраняется в req.rawBody до парсинга JSON.
 */
app.use(
  express.json({
    verify: (req: Request & { rawBody?: Buffer }, _res: Response, buf: Buffer) => {
      req.rawBody = buf;
    },
  })
);

// Маршруты
app.use('/invoice', invoiceRoutes);
app.use('/webhook', webhookRoutes);

// Health-check
app.get('/health', (_req: Request, res: Response) => {
  res.status(200).json({ status: 'ok' });
});

// Глобальная обработка ошибок
app.use(errorHandler);

export default app;
