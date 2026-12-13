import mongoose from 'mongoose';
import { mongoUriForConnect } from './lib/mongo-uri';
import Listing from '../src/models/Listing';

async function main() {
  const { config } = await import('dotenv');
  const envPath = require('path').resolve(process.cwd(), '.env.local');
  if (require('fs').existsSync(envPath)) config({ path: envPath });

  await mongoose.connect(mongoUriForConnect(process.env.MONGODB_URI!));
  const tags = await Listing.aggregate([
    { $unwind: '$tags' },
    { $match: { tags: /^chat-source:/ } },
    { $group: { _id: '$tags', n: { $sum: 1 } } },
    { $sort: { _id: 1 } },
  ]);
  for (const t of tags) console.log(`${t._id}: ${t.n}`);
  await mongoose.disconnect();
}

main().catch(console.error);
