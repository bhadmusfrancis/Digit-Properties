import { NextResponse } from 'next/server';
import { getSession } from '@/lib/get-session';
import { dbConnect } from '@/lib/db';
import User from '@/models/User';
import Listing from '@/models/Listing';
import SavedListing from '@/models/SavedListing';
import ListingLike from '@/models/ListingLike';
import AuthorLike from '@/models/AuthorLike';
import Claim from '@/models/Claim';
import { LISTING_STATUS, USER_ROLES } from '@/lib/constants';

/**
 * Apple App Store Guideline 5.1.1(v): account deletion must be available in-app.
 * Closes the user's listings (keeps public URLs), removes personal data, then deletes the user.
 */
export async function POST(req: Request) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const confirm = typeof body.confirm === 'string' ? body.confirm.trim() : '';
    if (confirm !== 'DELETE') {
      return NextResponse.json({ error: 'Type DELETE to confirm account deletion' }, { status: 400 });
    }

    await dbConnect();
    const user = await User.findById(session.user.id).lean();
    if (!user) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    if ((user as { role?: string }).role === USER_ROLES.ADMIN) {
      return NextResponse.json(
        { error: 'Admin accounts cannot be deleted in the app. Contact support.' },
        { status: 403 }
      );
    }

    const userId = session.user.id;

    await Listing.updateMany(
      { createdBy: userId },
      {
        $set: {
          status: LISTING_STATUS.CLOSED,
          agentName: 'Deleted user',
          agentPhone: '',
          agentEmail: '',
        },
      }
    );
    await Promise.all([
      SavedListing.deleteMany({ userId }),
      ListingLike.deleteMany({ userId }),
      AuthorLike.deleteMany({ userId }),
      Claim.deleteMany({ userId }),
    ]);
    await User.findByIdAndDelete(userId);

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'Failed to delete account' }, { status: 500 });
  }
}
