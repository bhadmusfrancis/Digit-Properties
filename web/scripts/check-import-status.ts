import mongoose from 'mongoose';
import { mongoUriForConnect } from './lib/mongo-uri';
import Listing from '../src/models/Listing';

async function main() {
  const { config } = await import('dotenv');
  const envPath = require('path').resolve(process.cwd(), '.env.local');
  if (require('fs').existsSync(envPath)) config({ path: envPath });

  await mongoose.connect(mongoUriForConnect(process.env.MONGODB_URI!));
  
  // Count listings created from the last import batch (NIGERIA MARKET 🏤🚗2)
  const batchTag = 'chat-source:nigeria-market-2';
  const importedListings = await Listing.find({ tags: batchTag }).select('_id title agentName agentPhone createdAt').lean();
  
  console.log(`Found ${importedListings.length} listings from NIGERIA MARKET 🏤🚗2 batch:`);
  importedListings.forEach((l, i) => {
    console.log(`${i+1}. ${l.title} | Agent: ${l.agentName || 'N/A'} | Phone: ${l.agentPhone || 'N/A'}`);
  });
  
  // Check for listings without phone numbers
  const noPhoneListings = importedListings.filter(l => !l.agentPhone || l.agentPhone === 'unknown');
  console.log(`\nListings without phone numbers: ${noPhoneListings.length}`);
  
  await mongoose.disconnect();
}

main().catch(console.error);