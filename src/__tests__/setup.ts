/// <reference types="jest" />

import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';

let mongoServer: MongoMemoryServer;

/**
 * Глобальный setup для тестов:
 * - Запускает in-memory MongoDB
 * - Подключает Mongoose
 */
beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  const uri = mongoServer.getUri();
  await mongoose.connect(uri);
});

/**
 * Очистка коллекций между тестами.
 */
afterEach(async () => {
  const collections = mongoose.connection.collections;
  for (const key in collections) {
    await collections[key].deleteMany({});
  }
});

/**
 * Закрытие подключений после всех тестов.
 */
afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});
