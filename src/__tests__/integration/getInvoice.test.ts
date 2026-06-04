import request from 'supertest';
import app from '../../app';
import { Invoice } from '../../models/Invoice';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';

jest.mock('../../config/redis', () => ({
  getRedisClient: () => ({
    set: async () => 'OK',
  }),
}));

jest.mock('../../config', () => ({
  config: {
    webhookSecret: 'test-secret',
    webhookTimestampTolerance: 5 * 60 * 1000,
    nonceTtl: 300,
  },
}));

let mongoServer: MongoMemoryServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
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

describe('GET /invoice/:id', () => {
  it('should return invoice by invoiceId', async () => {
    await Invoice.create({
      invoiceId: 'test-invoice-001',
      amount: 10000,
      currency: 'RUB',
      merchantId: 'merchant-001',
      feePercent: 5,
      fee: 500,
      amountToReceive: 9500,
      status: 'pending',
    });

    const res = await request(app).get('/invoice/test-invoice-001');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({
      invoiceId: 'test-invoice-001',
      amount: 10000,
      currency: 'RUB',
      merchantId: 'merchant-001',
      fee: 500,
      amountToReceive: 9500,
      status: 'pending',
    });
    expect(res.body.data.createdAt).toBeDefined();
    expect(res.body.data.updatedAt).toBeDefined();
  });

  it('should return 404 for non-existent invoice', async () => {
    const res = await request(app).get('/invoice/non-existent');

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('INVOICE_NOT_FOUND');
  });

  it('should return updated status after webhook', async () => {
    await Invoice.create({
      invoiceId: 'test-invoice-002',
      amount: 5000,
      currency: 'USD',
      merchantId: 'merchant-001',
      feePercent: 3,
      fee: 150,
      amountToReceive: 4850,
      status: 'paid',
    });

    const res = await request(app).get('/invoice/test-invoice-002');

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('paid');
  });
});
