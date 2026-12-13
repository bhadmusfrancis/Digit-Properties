import mongoose from 'mongoose';
import { mongoUriForConnect } from './lib/mongo-uri';
import Listing from '../src/models/Listing';

const PHONE = '+234 703 620 5586';

async function main() {
  const { config } = await import('dotenv');
  const envPath = require('path').resolve(process.cwd(), '.env.local');
  if (require('fs').existsSync(envPath)) config({ path: envPath });

  await mongoose.connect(mongoUriForConnect(process.env.MONGODB_URI!));

  const targets = await Listing.find({
    agentName: /kaybeeyankee/i,
    $or: [{ agentPhone: null }, { agentPhone: '' }, { agentPhone: { $exists: false } }],
  })
    .select('title agentName agentPhone')
    .lean();

  console.log(`kaybeeyankee listings missing phone: ${targets.length}`);
  for (const l of targets) {
    await Listing.findByIdAndUpdate(l._id, { $set: { agentPhone: PHONE } });
    console.log(`  updated: ${l.title}`);
  }

  // Also fix any lingering placeholder numbers on kaybeeyankee listings
  const placeholders = await Listing.find({
    agentName: /kaybeeyankee/i,
    agentPhone: /800\s*000\s*0000/,
  }).select('title agentPhone').lean();
  for (const l of placeholders) {
    await Listing.findByIdAndUpdate(l._id, { $set: { agentPhone: PHONE } });
    console.log(`  replaced placeholder on: ${l.title}`);
  }

  await mongoose.disconnect();
}

main().catch(console.error);
