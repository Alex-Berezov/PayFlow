import app from './app.js';
import { config } from './config/index.js';
import { connectDB } from './config/db.js';
import { connectRedis } from './config/redis.js';

async function start(): Promise<void> {
  try {
    // Подключение к базам данных
    await connectDB();
    await connectRedis();

    // Запуск сервера
    app.listen(config.port, () => {
      console.log(`🚀 PayFlow server running on port ${config.port}`);
    });
  } catch (error) {
    console.error('❌ Failed to start server:', error);
    process.exit(1);
  }
}

start();
