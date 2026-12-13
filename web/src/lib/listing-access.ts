import { LISTING_STATUS, USER_ROLES } from '@/lib/constants';

/** Normalize populated or raw `createdBy` from a listing document. */
export function getListingCreatedById(createdBy: unknown): string {
  if (createdBy && typeof createdBy === 'object' && '_id' in (createdBy as object)) {
    const id = (createdBy as { _id: unknown })._id;
    return id != null ? String(id) : '';
  }
  return createdBy != null ? String(createdBy) : '';
}

type SessionLike = { user?: { id?: string; role?: string } } | null;

const PUBLIC_LISTING_STATUSES: ReadonlySet<string> = new Set([
  LISTING_STATUS.ACTIVE,
  LISTING_STATUS.CLOSED,
  LISTING_STATUS.PAUSED,
]);

function isOwnerOrAdmin(args: { createdBy: unknown; session: SessionLike }): boolean {
  const role = args.session?.user?.role;
  if (role === USER_ROLES.ADMIN) return true;
  const uid = args.session?.user?.id;
  const ownerId = getListingCreatedById(args.createdBy);
  return !!uid && !!ownerId && uid === ownerId;
}

/**
 * Public listing page and anonymous APIs: drafts and pending-approval listings
 * are hidden unless the viewer is the owner or an admin.
 */
export function canViewListingOnSite(args: {
  status: string | undefined;
  createdBy: unknown;
  session: SessionLike;
}): boolean {
  if (args.status && PUBLIC_LISTING_STATUSES.has(args.status)) return true;
  return isOwnerOrAdmin(args);
}

/** Pending-approval listings hidden from the public (but not owners/admins). */
export function isListingPendingApprovalHidden(args: {
  status: string | undefined;
  createdBy: unknown;
  session: SessionLike;
}): boolean {
  return args.status === LISTING_STATUS.PENDING_APPROVAL && !canViewListingOnSite(args);
}
