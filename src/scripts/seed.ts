import mongoose from 'mongoose';
import { config } from '../config/index.js';
import { Merchant } from '../models/Merchant.js';

const merchants = [
  {
    merchantId: 'merchant-001',
    name: 'Test Shop',
    feePercent: 5,
  },
  {
    merchantId: 'merchant-002',
    name: 'Premium Store',
    feePercent: 3.5,
  },
  {
    merchantId: 'merchant-003',
    name: 'Budget Market',
    feePercent: 7,
  },
];

async function seed(): Promise<void> {
  try {
    await mongoose.connect(config.mongoUri);
    console.log('Connected to MongoDB');

    for (const data of merchants) {
      await Merchant.findOneAndUpdate(
        { merchantId: data.merchantId },
        data,
        { upsert: true, returnDocument: 'after' }
      );
      console.log(`✅ Merchant "${data.name}" (${data.merchantId}) — fee ${data.feePercent}%`);
    }

    console.log('\nSeed completed successfully!');
  } catch (error) {
    console.error('Seed failed:', error);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
  }
}

seed();
