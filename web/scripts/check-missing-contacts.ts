import mongoose from 'mongoose';
import { mongoUriForConnect } from './lib/mongo-uri';
import Listing from '../src/models/Listing';

const BATCHES = [
  'chat-source:nigeria-market-4',
  'chat-source:egun-awori-real-estate-property4',
];

const PLACEHOLDER = /234\s*800\s*000\s*0000/;

async function main() {
  const { config } = await import('dotenv');
  const envPath = require('path').resolve(process.cwd(), '.env.local');
  if (require('fs').existsSync(envPath)) config({ path: envPath });

  await mongoose.connect(mongoUriForConnect(process.env.MONGODB_URI!));

  for (const tag of BATCHES) {
    const listings = await Listing.find({ tags: tag })
      .select('title agentName agentPhone')
      .lean();
    const missing = listings.filter((l) => !l.agentPhone || !String(l.agentPhone).trim());
    const placeholder = listings.filter((l) => l.agentPhone && PLACEHOLDER.test(String(l.agentPhone).replace(/\D/g, '').replace(/^0+/, '0')));
    const ph = listings.filter((l) => {
      const d = String(l.agentPhone ?? '').replace(/\D/g, '');
      return d === '2348000000000' || d === '08000000000' || d === '80000000000';
    });
    console.log(`\n${tag}: total=${listings.length}`);
    console.log(`  missing agentPhone: ${missing.length}`);
    for (const l of missing) console.log(`    - ${l.title} (${l.agentName ?? 'no name'})`);
    console.log(`  placeholder +2348000000000: ${ph.length}`);
    for (const l of ph) console.log(`    - ${l.title} (${l.agentName ?? 'no name'} / ${l.agentPhone})`);

    const flagged = await Listing.find({
      tags: tag,
      agentName: /excellency|kaybee|pearl city/i,
    })
      .select('title agentName agentPhone')
      .lean();
    for (const l of flagged) console.log(`  [flagged] ${l.title} | ${l.agentName} | ${l.agentPhone ?? 'NONE'}`);
  }
  await mongoose.disconnect();
}

main().catch(console.error);
