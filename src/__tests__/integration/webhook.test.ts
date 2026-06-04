import crypto from 'crypto';
import request from 'supertest';
import app from '../../app';
import { Merchant } from '../../models/Merchant';
import { Invoice } from '../../models/Invoice';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';

const WEBHOOK_SECRET = 'test-webhook-secret';

// Мок Redis для nonce-проверки
const usedNonces = new Set<string>();

jest.mock('../../config/redis', () => ({
  getRedisClient: () => ({
    set: async (key: string, _value: string, _ex: string, _ttl: number, _nx: string) => {
      const nonce = key.replace('webhook:nonce:', '');
      if (usedNonces.has(nonce)) {
        return null;
      }
      usedNonces.add(nonce);
      return 'OK';
    },
  }),
}));

jest.mock('../../config', () => ({
  config: {
    webhookSecret: 'test-webhook-secret',
    webhookTimestampTolerance: 5 * 60 * 1000,
    nonceTtl: 300,
  },
}));

let mongoServer: MongoMemoryServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

beforeEach(async () => {
  usedNonces.clear();
});

afterEach(async () => {
  const collections = mongoose.connection.collections;
  for (const key in collections) {
    await collections[key].deleteMany({});
  }
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

function signBody(body: object, timestamp: string, nonce: string, secret: string = WEBHOOK_SECRET): string {
  const rawBody = JSON.stringify(body);
  const payload = `${timestamp}.${nonce}.${rawBody}`;
  return crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('hex');
}

async function createTestInvoice(invoiceId: string = 'test-invoice-001') {
  return Invoice.create({
    invoiceId,
    amount: 10000,
    currency: 'RUB',
    merchantId: 'merchant-001',
    feePercent: 5,
    fee: 500,
    amountToReceive: 9500,
    status: 'pending',
  });
}

describe('POST /webhook', () => {
  it('should update invoice status to paid', async () => {
    await createTestInvoice();
    const body = { invoiceId: 'test-invoice-001', status: 'paid' };
    const timestamp = Date.now().toString();
    const nonce = crypto.randomUUID();
    const signature = signBody(body, timestamp, nonce);

    const res = await request(app)
      .post('/webhook')
      .set('X-Signature', signature)
      .set('X-Timestamp', timestamp)
      .set('X-Nonce', nonce)
      .send(body);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.currentStatus).toBe('paid');
    expect(res.body.data.updated).toBe(true);

    // Проверяем в БД
    const invoice = await Invoice.findOne({ invoiceId: 'test-invoice-001' });
    expect(invoice?.status).toBe('paid');
  });

  it('should update invoice status to failed', async () => {
    await createTestInvoice();
    const body = { invoiceId: 'test-invoice-001', status: 'failed' };
    const timestamp = Date.now().toString();
    const nonce = crypto.randomUUID();
    const signature = signBody(body, timestamp, nonce);

    const res = await request(app)
      .post('/webhook')
      .set('X-Signature', signature)
      .set('X-Timestamp', timestamp)
      .set('X-Nonce', nonce)
      .send(body);

    expect(res.status).toBe(200);
    expect(res.body.data.currentStatus).toBe('failed');
    expect(res.body.data.updated).toBe(true);
  });

  it('should be idempotent — repeated webhook does not change status', async () => {
    await createTestInvoice();
    const body = { invoiceId: 'test-invoice-001', status: 'paid' };

    // Первый webhook
    const ts1 = Date.now().toString();
    const nc1 = 'nonce-1';
    const sig1 = signBody(body, ts1, nc1);
    await request(app)
      .post('/webhook')
      .set('X-Signature', sig1)
      .set('X-Timestamp', ts1)
      .set('X-Nonce', nc1)
      .send(body);

    // Второй webhook с тем же invoiceId
    const ts2 = Date.now().toString();
    const nc2 = 'nonce-2';
    const sig2 = signBody(body, ts2, nc2);
    const res = await request(app)
      .post('/webhook')
      .set('X-Signature', sig2)
      .set('X-Timestamp', ts2)
      .set('X-Nonce', nc2)
      .send(body);

    expect(res.status).toBe(200);
    expect(res.body.data.currentStatus).toBe('paid');
    expect(res.body.data.updated).toBe(false); // Не обновлено повторно
  });

  it('should return 404 for non-existent invoice', async () => {
    const body = { invoiceId: 'non-existent', status: 'paid' };
    const timestamp = Date.now().toString();
    const nonce = crypto.randomUUID();
    const signature = signBody(body, timestamp, nonce);

    const res = await request(app)
      .post('/webhook')
      .set('X-Signature', signature)
      .set('X-Timestamp', timestamp)
      .set('X-Nonce', nonce)
      .send(body);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('INVOICE_NOT_FOUND');
  });

  it('should reject webhook with invalid signature', async () => {
    const body = { invoiceId: 'test-invoice-001', status: 'paid' };

    const res = await request(app)
      .post('/webhook')
      .set('X-Signature', '0'.repeat(64)) // невалидная подпись
      .set('X-Timestamp', Date.now().toString())
      .set('X-Nonce', crypto.randomUUID())
      .send(body);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_SIGNATURE');
  });

  it('should reject webhook with expired timestamp', async () => {
    const body = { invoiceId: 'test-invoice-001', status: 'paid' };
    const oldTimestamp = (Date.now() - 10 * 60 * 1000).toString();
    const nonce = crypto.randomUUID();
    const signature = signBody(body, oldTimestamp, nonce);

    const res = await request(app)
      .post('/webhook')
      .set('X-Signature', signature)
      .set('X-Timestamp', oldTimestamp)
      .set('X-Nonce', nonce)
      .send(body);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('TIMESTAMP_EXPIRED');
  });

  it('should reject webhook with duplicate nonce', async () => {
    await createTestInvoice('invoice-a');
    await createTestInvoice('invoice-b');
    const fixedNonce = 'same-nonce';

    // Первый запрос
    const body1 = { invoiceId: 'invoice-a', status: 'paid' };
    const ts1 = Date.now().toString();
    const sig1 = signBody(body1, ts1, fixedNonce);
    await request(app)
      .post('/webhook')
      .set('X-Signature', sig1)
      .set('X-Timestamp', ts1)
      .set('X-Nonce', fixedNonce)
      .send(body1);

    // Второй запрос с тем же nonce
    const body2 = { invoiceId: 'invoice-b', status: 'paid' };
    const ts2 = Date.now().toString();
    const sig2 = signBody(body2, ts2, fixedNonce);
    const res = await request(app)
      .post('/webhook')
      .set('X-Signature', sig2)
      .set('X-Timestamp', ts2)
      .set('X-Nonce', fixedNonce)
      .send(body2);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DUPLICATE_NONCE');
  });

  it('should reject webhook with missing headers', async () => {
    const body = { invoiceId: 'test-invoice-001', status: 'paid' };

    const res = await request(app)
      .post('/webhook')
      .send(body);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('MISSING_HEADERS');
  });

  it('should reject webhook with invalid status value', async () => {
    const body = { invoiceId: 'test-invoice-001', status: 'invalid' };
    const timestamp = Date.now().toString();
    const nonce = crypto.randomUUID();
    const signature = signBody(body, timestamp, nonce);

    const res = await request(app)
      .post('/webhook')
      .set('X-Signature', signature)
      .set('X-Timestamp', timestamp)
      .set('X-Nonce', nonce)
      .send(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
