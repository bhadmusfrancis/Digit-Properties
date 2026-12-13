import mongoose from 'mongoose';
import { mongoUriForConnect } from './lib/mongo-uri';
import Listing from '../src/models/Listing';

async function main() {
  const { config } = await import('dotenv');
  const envPath = require('path').resolve(process.cwd(), '.env.local');
  if (require('fs').existsSync(envPath)) config({ path: envPath });

  await mongoose.connect(mongoUriForConnect(process.env.MONGODB_URI!));
  
  // Update listings for Bimbo Agboola
  const bimboResult = await Listing.updateMany(
    { 
      agentName: 'Bimbo Agboola',
      $or: [
        { agentPhone: { $in: [undefined, null, ''] } },
        { agentPhone: 'unknown' }
      ]
    },
    { 
      $set: { 
        agentPhone: '+234 802 321 8291',
        agentName: 'Bimbo Agboola'
      }
    }
  );
  
  // Update listings for Muritala Abiodun
  const muritalaResult = await Listing.updateMany(
    { 
      agentName: 'Muritala Abiodun',
      $or: [
        { agentPhone: { $in: [undefined, null, ''] } },
        { agentPhone: 'unknown' }
      ]
    },
    { 
      $set: { 
        agentPhone: '+234 708 462 0786',
        agentName: 'Muritala Abiodun'
      }
    }
  );
  
  console.log(`Updated ${bimboResult.modifiedCount} listings for Bimbo Agboola`);
  console.log(`Updated ${muritalaResult.modifiedCount} listings for Muritala Abiodun`);
  
  // Check remaining listings without phone numbers
  const batchTag = 'chat-source:misgram-nig-ltd2';
  const noPhoneListings = await Listing.find({ 
    tags: batchTag,
    $or: [
      { agentPhone: { $in: [undefined, null, ''] } },
      { agentPhone: 'unknown' }
    ]
  }).select('_id title agentName agentPhone').lean();
  
  console.log(`\nListings still without phone numbers: ${noPhoneListings.length}`);
  noPhoneListings.forEach(l => {
    console.log(`- ${l.title} | ${l.agentName || 'N/A'} | ${l.agentPhone || 'N/A'}`);
  });
  
  await mongoose.disconnect();
}

main().catch(console.error);