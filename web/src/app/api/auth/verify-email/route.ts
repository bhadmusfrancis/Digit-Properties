import { NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db';
import User from '@/models/User';
import { siteOrigin } from '@/lib/site-metadata';

const APP_URL = siteOrigin();

/**
 * GET /api/auth/verify-email?token=xxx[&app=1]
 * Verifies email from link in verification email; redirects to signin.
 * With app=1 (links sent to the mobile app), the signin redirect keeps
 * app=1 so the page can hand the user back to the app.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const token = searchParams.get('token');
  const app = searchParams.get('app') === '1' ? '&app=1' : '';
  if (!token?.trim()) {
    return NextResponse.redirect(`${APP_URL}/auth/signin?error=InvalidVerification${app}`);
  }
  try {
    await dbConnect();
    const user = await User.findOne({
      emailVerificationToken: token,
      emailVerificationExpires: { $gt: new Date() },
    });
    if (!user) {
      return NextResponse.redirect(`${APP_URL}/auth/signin?error=InvalidOrExpired${app}`);
    }
    user.verifiedAt = new Date();
    user.emailVerificationToken = undefined;
    user.emailVerificationExpires = undefined;
    await user.save();
    return NextResponse.redirect(`${APP_URL}/auth/signin?verified=1${app}`);
  } catch (e) {
    console.error('[verify-email]', e);
    return NextResponse.redirect(`${APP_URL}/auth/signin?error=VerificationFailed${app}`);
  }
}
