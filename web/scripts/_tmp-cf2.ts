import { config } from 'dotenv';
config({ path: '.env.local' });
import mongoose from 'mongoose';
import { mongoUriForConnect } from './lib/mongo-uri';

async function main() {
  await mongoose.connect(mongoUriForConnect(process.env.MONGODB_URI!));
  const db = mongoose.connection.db!;
  const col = db.collection('listings');
  const total = await col.countDocuments({});
  const cld = await col.countDocuments({ $or: [{ 'images.url': /res\.cloudinary\.com/i }, { 'videos.url': /res\.cloudinary\.com/i }] });
  const cfImg = await col.countDocuments({ $or: [{ 'images.url': /imagedelivery\.net/i }, { 'videos.url': /imagedelivery\.net/i }] });
  const sample = await col.findOne({ 'images.url': { $exists: true, $not: /cloudinary/ } }, { projection: { 'images.url': { $slice: 3 } } });
  console.log({ total, withCloudinary: cld, withCloudflare: cfImg });
  console.log('non-cld sample:', JSON.stringify((sample as any)?.images?.slice(0, 3)));
  await mongoose.disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
