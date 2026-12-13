import { config } from 'dotenv';
config({ path: '.env.local' });
import mongoose from 'mongoose';
import { mongoUriForConnect } from './lib/mongo-uri';

async function main() {
  await mongoose.connect(mongoUriForConnect(process.env.MONGODB_URI!));
  const col = mongoose.connection.db!.collection('listings');
  const q = { $or: [{ 'images.url': /res\.cloudinary\.com/i }, { 'videos.url': /res\.cloudinary\.com/i }] };
  const total = await col.countDocuments(q);
  const fp = await col.countDocuments({ ...q, tags: /^wa-fp:/ });
  const src = await col.countDocuments({ ...q, tags: /^chat-source:/ });
  const fpAndSrc = await col.countDocuments({ ...q, tags: { $all: [/^wa-fp:/, /^chat-source:/] } });
  const att = await col.countDocuments({ ...q, tags: /^wa-att:/ });
  const ts = await col.countDocuments({ ...q, tags: /^wa-ts:/ });
  const noFp = await col.countDocuments({ ...q, tags: { $not: /^wa-fp:/ } });
  console.log({ total, waFp: fp, chatSource: src, fpAndSource: fpAndSrc, waAtt: att, waTs: ts, noFp });
  // sample tags of a no-fp listing
  const s = await col.findOne({ ...q, tags: { $not: /^wa-fp:/ } }, { projection: { tags: 1, source: 1, createdBy: 1 } });
  console.log('noFp sample:', JSON.stringify(s));
  await mongoose.disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
