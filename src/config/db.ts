import mongoose from 'mongoose';
import { config } from './index.js';

export async function connectDB(): Promise<void> {
  await mongoose.connect(config.mongoUri);
  console.log('✅ MongoDB connected');
}

export async function disconnectDB(): Promise<void> {
  await mongoose.disconnect();
  console.log('MongoDB disconnected');
}
