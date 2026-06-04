import dotenv from 'dotenv';

dotenv.config();

export const config = {
  port: parseInt(process.env.PORT || '3000', 10),
  mongoUri: process.env.MONGO_URI || 'mongodb://localhost:27017/payflow',
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  webhookSecret: process.env.WEBHOOK_SECRET || 'default-secret',

  /** Максимальное отклонение timestamp webhook от текущего времени (мс) */
  webhookTimestampTolerance: 5 * 60 * 1000, // 5 минут

  /** TTL для nonce в Redis (секунды) */
  nonceTtl: 5 * 60, // 5 минут
};
