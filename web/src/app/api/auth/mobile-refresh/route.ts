import { NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db';
import User from '@/models/User';
import { USER_ROLES } from '@/lib/constants';
import { signToken, verifyToken } from '@/lib/auth-token';

// Expired tokens can still be refreshed within this window — rescues users
// whose 30-day token lapsed without forcing them to sign in again.
const REFRESH_GRACE_SEC = 30 * 24 * 60 * 60; // 30 days past exp

export async function POST(req: Request) {
  try {
    const header = req.headers.get('authorization') || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const payload = token ? verifyToken(token, { ignoreExpiry: true }) : null;
    if (!payload) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const now = Math.floor(Date.now() / 1000);
    if (payload.exp && payload.exp < now - REFRESH_GRACE_SEC) {
      return NextResponse.json({ error: 'Session expired' }, { status: 401 });
    }
    await dbConnect();
    const user = await User.findById(payload.id);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const role = user.role ?? USER_ROLES.GUEST;
    const newToken = signToken({
      id: user._id.toString(),
      email: user.email,
      name: user.name,
      role,
    });
    return NextResponse.json({
      token: newToken,
      user: {
        id: user._id.toString(),
        email: user.email,
        name: user.name,
        role,
      },
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'Refresh failed' }, { status: 500 });
  }
}
