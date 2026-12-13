import mongoose from 'mongoose';
import { mongoUriForConnect } from './lib/mongo-uri';
import Listing from '../src/models/Listing';
import { parseWhatsAppListingText } from '../src/lib/whatsapp-listing-parser';
import { listingSchema } from '../src/lib/validations';
import { ensureUniqueListingSlug } from '../src/lib/listing-slug';
import { prepareListingFieldsForSeo } from '../src/lib/listing-seo-prep';
import { readFileSync } from 'fs';
import path from 'path';
import { cleanBodyForParser, parseMessageMeta, splitChatMessages, listingFingerprint } from './lib/chat-import-utils';
import { stripContactPhonesFromText } from '../src/lib/whatsapp-listing-parser';

async function main() {
  const { config } = await import('dotenv');
  const envPath = require('path').resolve(process.cwd(), '.env.local');
  if (require('fs').existsSync(envPath)) config({ path: envPath });

  await mongoose.connect(mongoUriForConnect(process.env.MONGODB_URI!));
  
  const chatPath = path.join(process.cwd(), '..', 'WhatsApp Chat - NIGERIA MARKET 🏤🚗4', 'chat.txt');
  const raw = readFileSync(chatPath, 'utf8');
  const messages = splitChatMessages(raw);
  
  console.log(`Processing ${messages.length} messages...`);
  
  let created = 0;
  let skipped = 0;
  
  for (const full of messages) {
    try {
      const { body, senderName, senderPhone } = parseMessageMeta(full);
      const clean = cleanBodyForParser(body);
      
      if (clean.length < 15) continue;
      
      const one = parseWhatsAppListingText(clean);
      if (!one.parsed.agentPhone && senderPhone) one.parsed.agentPhone = senderPhone;
      
      if (one.parsed.price <= 0) {
        skipped++;
        continue;
      }
      
      let description = stripContactPhonesFromText(one.parsed.description);
      if (description.length < 20) description = `${description}\n\n(Imported from WhatsApp chat.)`.slice(0, 5000);
      if (description.length > 5000) description = description.slice(0, 5000);
      
      const fp = listingFingerprint(clean, senderPhone);
      const fpTag = `wa-fp:${fp}`;
      
      const payload = {
        title: one.parsed.title.slice(0, 200),
        description,
        listingType: one.parsed.listingType,
        propertyType: one.parsed.propertyType,
        price: one.parsed.price,
        location: one.parsed.location,
        bedrooms: one.parsed.bedrooms,
        bathrooms: one.parsed.bathrooms,
        toilets: one.parsed.toilets ?? 0,
        area: one.parsed.area,
        amenities: one.parsed.amenities?.length ? one.parsed.amenities : [],
        tags: [...new Set([...(one.parsed.tags || []), 'whatsapp-import', 'whatsapp-chat-import', 'chat-source:nigeria-market-4', fpTag])],
        agentName: one.parsed.agentName || senderName,
        agentPhone: one.parsed.agentPhone || senderPhone,
        agentEmail: one.parsed.agentEmail,
        rentPeriod: one.parsed.rentPeriod,
        contactSource: 'author' as const,
        status: 'active' as const,
        images: [],
        videos: [],
      };
      
      if (payload.listingType === 'rent' && !payload.rentPeriod) {
        payload.rentPeriod = 'year';
      }
      
      const validated = listingSchema.safeParse(payload);
      if (!validated.success) {
        skipped++;
        continue;
      }
      
      const seoCreate = prepareListingFieldsForSeo({
        title: validated.data.title,
        description: validated.data.description,
        price: validated.data.price,
        listingType: validated.data.listingType,
        rentPeriod: validated.data.rentPeriod,
        propertyType: validated.data.propertyType,
        propertyTypes: validated.data.propertyTypes,
        location: validated.data.location,
        images: validated.data.images,
        videos: validated.data.videos,
        tags: validated.data.tags,
        bedrooms: validated.data.bedrooms,
        bathrooms: validated.data.bathrooms,
        toilets: validated.data.toilets,
        area: validated.data.area,
        amenities: validated.data.amenities,
      });
      
      await Listing.create({
        ...validated.data,
        description: seoCreate.description,
        ...(seoCreate.originalDescription ? { originalDescription: seoCreate.originalDescription } : {}),
        images: seoCreate.images,
        videos: seoCreate.videos.length ? seoCreate.videos : [],
        tags: seoCreate.tags,
        slug: await ensureUniqueListingSlug({
          title: validated.data.title,
          location: validated.data.location,
        }),
        createdBy: '68b31e98f4d050d506dc61c3', // fabhainternation@gmail.com user ID
        createdByType: 'user',
        viewCount: 0,
      });
      
      created++;
      if (created % 10 === 0) {
        console.log(`Created ${created} listings...`);
      }
    } catch (error) {
      console.error('Error processing message:', error);
      skipped++;
    }
  }
  
  console.log(`Import complete: ${created} created, ${skipped} skipped`);
  await mongoose.disconnect();
}

main().catch(console.error);