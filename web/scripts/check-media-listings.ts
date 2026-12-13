import mongoose from 'mongoose';
import { mongoUriForConnect } from './lib/mongo-uri';
import Listing from '../src/models/Listing';

async function main() {
  const { config } = await import('dotenv');
  const envPath = require('path').resolve(process.cwd(), '.env.local');
  if (require('fs').existsSync(envPath)) config({ path: envPath });

  await mongoose.connect(mongoUriForConnect(process.env.MONGODB_URI!));
  
  // Check all listings from recent WhatsApp imports
  const batchTags = [
    'chat-source:misgram-nig-ltd2',
    'chat-source:nigeria-market-3', 
    'chat-source:nigeria-market-4',
    'chat-source:direct-or-closeable-briefs3'
  ];
  
  for (const batchTag of batchTags) {
    const listings = await Listing.find({ tags: batchTag }).select('_id title images videos tags').lean();
    const withMedia = listings.filter(l => l.images.length > 0 || l.videos.length > 0);
    const withoutMedia = listings.filter(l => l.images.length === 0 && l.videos.length === 0);
    
    console.log(`\n${batchTag}:`);
    console.log(`  Total listings: ${listings.length}`);
    console.log(`  With media: ${withMedia.length}`);
    console.log(`  Without media: ${withoutMedia.length}`);
    
    // Show some examples of listings without media
    if (withoutMedia.length > 0) {
      console.log(`  Examples without media:`);
      withoutMedia.slice(0, 3).forEach(l => {
        console.log(`    - ${l.title} (ID: ${l._id})`);
      });
    }
  }
  
  await mongoose.disconnect();
}

main().catch(console.error);