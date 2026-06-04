import request from 'supertest';
import app from '../../app';
import { Merchant } from '../../models/Merchant';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';

// Мок Redis (не нужен для invoice endpoints)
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

describe('POST /invoice', () => {
  beforeEach(async () => {
    // Создаём тестового мерчанта
    await Merchant.create({
      merchantId: 'merchant-001',
      name: 'Test Shop',
      feePercent: 5,
    });
  });

  it('should create an invoice successfully', async () => {
    const res = await request(app)
      .post('/invoice')
      .send({
        amount: 10000,
        currency: 'RUB',
        merchantId: 'merchant-001',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({
      amount: 10000,
      currency: 'RUB',
      merchantId: 'merchant-001',
      feePercent: 5,
      fee: 500,
      amountToReceive: 9500,
      status: 'pending',
    });
    expect(res.body.data.invoiceId).toBeDefined();
  });

  it('should return 404 for non-existent merchant', async () => {
    const res = await request(app)
      .post('/invoice')
      .send({
        amount: 10000,
        currency: 'RUB',
        merchantId: 'non-existent',
      });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('MERCHANT_NOT_FOUND');
  });

  it('should return 400 for missing amount', async () => {
    const res = await request(app)
      .post('/invoice')
      .send({
        currency: 'RUB',
        merchantId: 'merchant-001',
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('should return 400 for non-integer amount', async () => {
    const res = await request(app)
      .post('/invoice')
      .send({
        amount: 100.50,
        currency: 'RUB',
        merchantId: 'merchant-001',
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('should return 400 for negative amount', async () => {
    const res = await request(app)
      .post('/invoice')
      .send({
        amount: -100,
        currency: 'RUB',
        merchantId: 'merchant-001',
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('should return 400 for missing currency', async () => {
    const res = await request(app)
      .post('/invoice')
      .send({
        amount: 10000,
        merchantId: 'merchant-001',
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('should return 400 for missing merchantId', async () => {
    const res = await request(app)
      .post('/invoice')
      .send({
        amount: 10000,
        currency: 'RUB',
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('should uppercase currency', async () => {
    const res = await request(app)
      .post('/invoice')
      .send({
        amount: 5000,
        currency: 'usd',
        merchantId: 'merchant-001',
      });

    expect(res.status).toBe(201);
    expect(res.body.data.currency).toBe('USD');
  });
});
