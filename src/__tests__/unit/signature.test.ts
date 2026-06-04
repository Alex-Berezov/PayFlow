import crypto from 'crypto';
import express, { Request, Response } from 'express';
import request from 'supertest';
import { verifySignature } from '../../middlewares/verifySignature';

// Мок Redis
jest.mock('../../config/redis', () => {
  const usedNonces = new Set<string>();
  return {
    getRedisClient: () => ({
      set: async (key: string, value: string, ex: string, ttl: number, nx: string) => {
        const nonce = key.replace('webhook:nonce:', '');
        if (usedNonces.has(nonce)) {
          return null; // nonce уже использован
        }
        usedNonces.add(nonce);
        return 'OK';
      },
    }),
    // Экспортируем для очистки между тестами
    __resetNonces: () => usedNonces.clear(),
  };
});

const WEBHOOK_SECRET = 'test-webhook-secret-key-2024';

// Мок конфига
jest.mock('../../config', () => ({
  config: {
    webhookSecret: 'test-webhook-secret-key-2024',
    webhookTimestampTolerance: 5 * 60 * 1000,
    nonceTtl: 300,
  },
}));

function createSignedRequest(body: object, options: {
  secret?: string;
  timestamp?: string;
  nonce?: string;
} = {}) {
  const rawBody = JSON.stringify(body);
  const ts = options.timestamp || Date.now().toString();
  const nc = options.nonce || crypto.randomUUID();
  const secret = options.secret || WEBHOOK_SECRET;

  const signaturePayload = `${ts}.${nc}.${rawBody}`;
  const signature = crypto
    .createHmac('sha256', secret)
    .update(signaturePayload)
    .digest('hex');

  return { rawBody, signature, timestamp: ts, nonce: nc };
}

function createTestApp() {
  const app = express();
  app.use(express.json({
    verify: (req: Request & { rawBody?: Buffer }, _res: Response, buf: Buffer) => {
      req.rawBody = buf;
    },
  }));
  app.post('/test', verifySignature, (req: Request, res: Response) => {
    res.status(200).json({ success: true });
  });
  return app;
}

describe('verifySignature middleware', () => {
  const app = createTestApp();

  beforeEach(() => {
    // Очистить использованные nonce
    const redisMock = require('../../config/redis');
    if (redisMock.__resetNonces) redisMock.__resetNonces();
  });

  it('should pass with valid signature, timestamp, and nonce', async () => {
    const body = { invoiceId: 'test-123', status: 'paid' };
    const { signature, timestamp, nonce } = createSignedRequest(body);

    const res = await request(app)
      .post('/test')
      .set('X-Signature', signature)
      .set('X-Timestamp', timestamp)
      .set('X-Nonce', nonce)
      .send(body);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('should reject request with missing headers', async () => {
    const res = await request(app)
      .post('/test')
      .send({ invoiceId: 'test-123', status: 'paid' });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('MISSING_HEADERS');
  });

  it('should reject request with invalid signature', async () => {
    const body = { invoiceId: 'test-123', status: 'paid' };
    const { timestamp, nonce } = createSignedRequest(body);

    const res = await request(app)
      .post('/test')
      .set('X-Signature', 'invalid-signature-hex-value-0000000000000000000000000000000000000000000000000000000000000000')
      .set('X-Timestamp', timestamp)
      .set('X-Nonce', nonce)
      .send(body);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_SIGNATURE');
  });

  it('should reject request with wrong secret', async () => {
    const body = { invoiceId: 'test-123', status: 'paid' };
    const { signature, timestamp, nonce } = createSignedRequest(body, {
      secret: 'wrong-secret',
    });

    const res = await request(app)
      .post('/test')
      .set('X-Signature', signature)
      .set('X-Timestamp', timestamp)
      .set('X-Nonce', nonce)
      .send(body);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_SIGNATURE');
  });

  it('should reject request with expired timestamp', async () => {
    const body = { invoiceId: 'test-123', status: 'paid' };
    const oldTimestamp = (Date.now() - 10 * 60 * 1000).toString(); // 10 минут назад
    const { signature, nonce } = createSignedRequest(body, {
      timestamp: oldTimestamp,
    });

    const res = await request(app)
      .post('/test')
      .set('X-Signature', signature)
      .set('X-Timestamp', oldTimestamp)
      .set('X-Nonce', nonce)
      .send(body);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('TIMESTAMP_EXPIRED');
  });

  it('should reject request with duplicate nonce', async () => {
    const body = { invoiceId: 'test-123', status: 'paid' };
    const fixedNonce = 'duplicate-nonce-123';
    const { signature, timestamp } = createSignedRequest(body, { nonce: fixedNonce });

    // Первый запрос — успешный
    await request(app)
      .post('/test')
      .set('X-Signature', signature)
      .set('X-Timestamp', timestamp)
      .set('X-Nonce', fixedNonce)
      .send(body);

    // Второй запрос с тем же nonce — отклонение
    const { signature: sig2, timestamp: ts2 } = createSignedRequest(body, { nonce: fixedNonce });
    const res = await request(app)
      .post('/test')
      .set('X-Signature', sig2)
      .set('X-Timestamp', ts2)
      .set('X-Nonce', fixedNonce)
      .send(body);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DUPLICATE_NONCE');
  });
});
