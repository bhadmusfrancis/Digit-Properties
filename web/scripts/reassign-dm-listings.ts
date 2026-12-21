/**
 * Reassign DM-imported listings to their senders once the sender verifies
 * their WhatsApp number on an account.
 *
 * Background: DM imports tag each listing `wa-sender:<digits>` and, when the
 * sender's phone isn't a verified User.phone, fall back to the --email author.
 * This script finds those fallback-owned listings and moves them to the
 * verified account, then emails the user (unless --no-email).
 *
 *   npx tsx scripts/reassign-dm-listings.ts               dry-run report
 *   npx tsx scripts/reassign-dm-listings.ts --apply       reassign + email
 *   npx tsx scripts/reassign-dm-listings.ts --apply --email ops@x.com
 */
import path from 'path';
import { config } from 'dotenv';

const AUTHOR_EMAIL_DEFAULT = 'fabhainternation@gmail.com';

function argValue(flag: string): string | null {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : null;
}

async function main() {
  config({ path: path.resolve(process.cwd(), '.env.local') });
  const apply = process.argv.includes('--apply');
  const noEmail = process.argv.includes('--no-email');
  const authorEmail = (argValue('--email') || AUTHOR_EMAIL_DEFAULT).toLowerCase().trim();

  const mongoose = (await import('mongoose')).default;
  const Listing = (await import('../src/models/Listing')).default;
  const User = (await import('../src/models/User')).default;
  const { mongoUriForConnect } = await import('./lib/mongo-uri');
  const { normalizePhone } = await import('../src/lib/phone-verify');

  await mongoose.connect(mongoUriForConnect(process.env.MONGODB_URI || ''));

  const author = await User.findOne({ email: authorEmail }).select('_id').lean();
  if (!author) {
    console.error(`Fallback author not found: ${authorEmail}`);
    process.exit(1);
  }

  // Fallback-owned DM listings carrying a sender tag.
  const pending = await Listing.find({
    createdBy: author._id,
    tags: { $all: ['whatsapp-chat-import', /^chat-source:live-dm-/, /^wa-sender:/] },
  })
    .select('_id title slug tags')
    .lean();

  console.log(`${pending.length} fallback-owned DM listing(s) with a sender tag`);

  // Group by sender phone -> resolve verified users once.
  const byPhone = new Map<string, typeof pending>();
  for (const l of pending) {
    const tags = (l as { tags?: string[] }).tags ?? [];
    const t = tags.find((x) => x.startsWith('wa-sender:'));
    if (!t) continue;
    const digits = t.slice('wa-sender:'.length);
    const list = byPhone.get(digits) ?? [];
    list.push(l);
    byPhone.set(digits, list);
  }

  const { sendChatUploadListingEmail } = await import('../src/lib/email');

  let reassigned = 0;
  const unclaimed: string[] = [];
  for (const [digits, listings] of byPhone) {
    const phone = normalizePhone(digits);
    const user = await User.findOne({ phone, phoneVerifiedAt: { $ne: null } })
      .select('_id email name role')
      .lean();
    if (!user || (user as { role?: string }).role === 'admin') {
      unclaimed.push(`${digits} (${listings.length} listing(s))`);
      continue;
    }
    const u = user as { _id: unknown; email?: string; name?: string };
    console.log(`${apply ? 'Reassigning' : 'Would reassign'} ${listings.length} listing(s) → ${u.email} (+${digits})`);
    for (const l of listings) {
      const row = l as { _id: unknown; title?: string; slug?: string };
      if (apply) {
        await Listing.updateOne({ _id: row._id }, { $set: { createdBy: u._id } });
        if (!noEmail && u.email) {
          await sendChatUploadListingEmail({
            to: String(u.email),
            name: String(u.name || ''),
            listingTitle: row.title || 'Property listing',
            listingId: String(row._id),
            listingSlug: row.slug,
          });
        }
      }
      reassigned++;
    }
  }

  console.log(`\n${apply ? 'Reassigned' : 'To reassign'}: ${reassigned}`);
  if (unclaimed.length) {
    console.log('Still unverified / admin-only senders:');
    for (const s of unclaimed) console.log(`  - ${s}`);
  }
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
