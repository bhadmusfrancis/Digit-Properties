import { config } from 'dotenv';
config({ path: '.env.local' });
import mongoose from 'mongoose';
import { mongoUriForConnect } from './lib/mongo-uri';

async function main() {
  await mongoose.connect(mongoUriForConnect(process.env.MONGODB_URI!));
  const col = mongoose.connection.db!.collection('listings');
  const withAtt = await col.countDocuments({ tags: /^wa-att:/ });
  const withFp = await col.countDocuments({ tags: /^wa-fp:/ });
  const cldWithAtt = await col.countDocuments({
    tags: /^wa-att:/,
    $or: [{ 'images.url': /res\.cloudinary\.com/i }, { 'videos.url': /res\.cloudinary\.com/i }],
  });
  const sample = await col.findOne(
    { tags: /^wa-att:/, 'images.url': /res\.cloudinary\.com/i },
    { projection: { tags: 1, 'images.url': 1, 'videos.url': 1 } }
  );
  console.log({ withAtt, withFp, cloudinaryWithAtt: cldWithAtt });
  console.log(JSON.stringify(sample, null, 2)?.slice(0, 1500));
  await mongoose.disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
