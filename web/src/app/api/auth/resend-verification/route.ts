import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { dbConnect } from '@/lib/db';
import User from '@/models/User';
import { sendVerificationEmail } from '@/lib/email';
import { resendVerificationSchema } from '@/lib/validations';
import { siteOrigin } from '@/lib/site-metadata';

const APP_URL = siteOrigin();
const VERIFY_EXPIRY_HOURS = 24;

/**
 * POST /api/auth/resend-verification
 * Body: { email: string }
 * Finds unverified user by email, issues new token, sends verification email.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const parsed = resendVerificationSchema.safeParse(body);
    if (!parsed.success) {
      const first = parsed.error.errors[0];
      return NextResponse.json({ error: first?.message ?? 'Invalid input' }, { status: 400 });
    }
    const { email, client } = parsed.data;
    await dbConnect();
    const user = await User.findOne({ email });
    if (!user) {
      return NextResponse.json({ error: 'No account found with this email' }, { status: 404 });
    }
    if (user.verifiedAt) {
      return NextResponse.json({ error: 'Account is already verified. You can sign in.' }, { status: 400 });
    }
    const emailVerificationToken = crypto.randomBytes(32).toString('hex');
    const emailVerificationExpires = new Date(Date.now() + VERIFY_EXPIRY_HOURS * 60 * 60 * 1000);
    user.emailVerificationToken = emailVerificationToken;
    user.emailVerificationExpires = emailVerificationExpires;
    await user.save();
    const appParam = client === 'app' ? '&app=1' : '';
    const verifyUrl = `${APP_URL}/api/auth/verify-email?token=${encodeURIComponent(emailVerificationToken)}${appParam}`;
    const result = await sendVerificationEmail(user.email, user.name, verifyUrl);
    if (!result.ok) {
      console.error('[resend-verification] send failed for', user.email);
      return NextResponse.json(
        { error: 'Failed to send verification email. Please try again later.' },
        { status: 502 }
      );
    }
    return NextResponse.json({ ok: true, message: 'Verification email sent. Check your inbox and spam folder.' });
  } catch (e) {
    console.error('[resend-verification]', e);
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 });
  }
}
