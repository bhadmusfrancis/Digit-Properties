import { config } from 'dotenv';
config({ path: '.env.local' });
import mongoose from 'mongoose';
import { mongoUriForConnect } from './lib/mongo-uri';

async function main() {
  await mongoose.connect(mongoUriForConnect(process.env.MONGODB_URI!));
  const db = mongoose.connection.db!;
  const col = db.collection('listings');
  const cfImg = await col.findOne({ 'images.url': /imagedelivery\.net/i }, { projection: { 'images.$': 1 } });
  const r2 = await col.findOne({ 'videos.url': /^https?:\/\/(?!.*cloudinary)/i }, { projection: { 'videos.$': 1 } });
  console.log('CF image URL sample:', (cfImg as any)?.images?.[0]?.url || 'NONE');
  console.log('R2 video URL sample:', (r2 as any)?.videos?.[0]?.url || 'NONE');
  await mongoose.disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
