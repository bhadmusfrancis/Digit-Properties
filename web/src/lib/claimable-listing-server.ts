import type { Types } from 'mongoose';
import User from '@/models/User';
import { USER_ROLES } from '@/lib/constants';

/** IDs of users with role BOT — for Mongo queries without populate. */
const BOT_IDS_TTL_MS = 5 * 60 * 1000;
let botIdsCache: { ids: Types.ObjectId[]; at: number } | null = null;

export async function getBotUserObjectIds(): Promise<Types.ObjectId[]> {
  const now = Date.now();
  if (botIdsCache && now - botIdsCache.at < BOT_IDS_TTL_MS) return botIdsCache.ids;
  const ids = await User.find({ role: USER_ROLES.BOT }).distinct('_id');
  botIdsCache = { ids: ids as Types.ObjectId[], at: now };
  return botIdsCache.ids;
}

/** Match listings that are claimable (bot type or created by bot account). */
export async function claimableListingsMatch(): Promise<Record<string, unknown>> {
  const botIds = await getBotUserObjectIds();
  return {
    $or: [
      { createdByType: 'bot' },
      ...(botIds.length > 0 ? [{ createdBy: { $in: botIds } }] : []),
    ],
  };
}
