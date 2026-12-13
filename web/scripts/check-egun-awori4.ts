import mongoose from 'mongoose';
import { mongoUriForConnect } from './lib/mongo-uri';
import Listing from '../src/models/Listing';

async function main() {
  const { config } = await import('dotenv');
  const envPath = require('path').resolve(process.cwd(), '.env.local');
  if (require('fs').existsSync(envPath)) config({ path: envPath });

  await mongoose.connect(mongoUriForConnect(process.env.MONGODB_URI!));
  const tag = 'chat-source:egun-awori-real-estate-property4';
  const total = await Listing.countDocuments({ tags: tag });
  const withMedia = await Listing.countDocuments({
    tags: tag,
    $or: [{ 'images.0': { $exists: true } }, { 'videos.0': { $exists: true } }],
  });
  const noPhone = await Listing.find({ tags: tag, $or: [{ agentPhone: null }, { agentPhone: '' }, { agentPhone: { $exists: false } }] })
    .select('title agentName')
    .lean();
  console.log(`Batch ${tag}: total=${total}, withMedia=${withMedia}, withoutMedia=${total - withMedia}`);
  console.log(`Missing phone: ${noPhone.length}`);
  for (const l of noPhone) console.log(`  - ${l.title} (${l.agentName})`);
  await mongoose.disconnect();
}

main().catch(console.error);
