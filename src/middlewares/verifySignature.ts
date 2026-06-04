import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { config } from '../config/index.js';
import { getRedisClient } from '../config/redis.js';

/**
 * Middleware: проверка HMAC-SHA256 подписи webhook-запроса.
 *
 * Проверяет:
 * 1. Наличие заголовков X-Signature, X-Timestamp, X-Nonce
 * 2. Актуальность timestamp (не старше webhookTimestampTolerance)
 * 3. Уникальность nonce через Redis (SETNX с TTL)
 * 4. HMAC-SHA256 подпись тела запроса (timing-safe сравнение)
 *
 * Требует raw body в req.rawBody (настраивается в app.ts).
 */
export async function verifySignature(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const signature = req.headers['x-signature'] as string | undefined;
    const timestamp = req.headers['x-timestamp'] as string | undefined;
    const nonce = req.headers['x-nonce'] as string | undefined;

    // 1. Проверить наличие заголовков
    if (!signature || !timestamp || !nonce) {
      res.status(401).json({
        success: false,
        error: {
          code: 'MISSING_HEADERS',
          message: 'X-Signature, X-Timestamp, and X-Nonce headers are required',
        },
      });
      return;
    }

    // 2. Проверить актуальность timestamp (защита от replay-атак)
    const requestTime = parseInt(timestamp, 10);
    if (isNaN(requestTime)) {
      res.status(401).json({
        success: false,
        error: {
          code: 'INVALID_TIMESTAMP',
          message: 'X-Timestamp must be a valid Unix timestamp in milliseconds',
        },
      });
      return;
    }

    const now = Date.now();
    const timeDiff = Math.abs(now - requestTime);
    if (timeDiff > config.webhookTimestampTolerance) {
      res.status(401).json({
        success: false,
        error: {
          code: 'TIMESTAMP_EXPIRED',
          message: 'Request timestamp is too old or too far in the future',
        },
      });
      return;
    }

    // 3. Проверить уникальность nonce через Redis
    const redis = getRedisClient();
    const nonceKey = `webhook:nonce:${nonce}`;
    const nonceSet = await redis.set(nonceKey, '1', 'EX', config.nonceTtl, 'NX');

    if (!nonceSet) {
      res.status(409).json({
        success: false,
        error: {
          code: 'DUPLICATE_NONCE',
          message: 'This nonce has already been used',
        },
      });
      return;
    }

    // 4. Проверить HMAC-SHA256 подпись
    const rawBody = req.rawBody;
    if (!rawBody) {
      res.status(500).json({
        success: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Raw body is not available for signature verification',
        },
      });
      return;
    }

    const signaturePayload = `${timestamp}.${nonce}.${rawBody.toString('utf8')}`;

    const expectedSignature = crypto
      .createHmac('sha256', config.webhookSecret)
      .update(signaturePayload)
      .digest('hex');

    // Timing-safe comparison (защита от timing-атак)
    const signatureBuffer = Buffer.from(signature, 'hex');
    const expectedBuffer = Buffer.from(expectedSignature, 'hex');

    if (
      signatureBuffer.length !== expectedBuffer.length ||
      !crypto.timingSafeEqual(signatureBuffer, expectedBuffer)
    ) {
      res.status(401).json({
        success: false,
        error: {
          code: 'INVALID_SIGNATURE',
          message: 'Webhook signature verification failed',
        },
      });
      return;
    }

    next();
  } catch (error) {
    next(error);
  }
}
