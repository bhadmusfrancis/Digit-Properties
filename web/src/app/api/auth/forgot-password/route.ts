import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { dbConnect } from '@/lib/db';
import User from '@/models/User';
import { sendPasswordResetEmail } from '@/lib/email';
import { forgotPasswordSchema } from '@/lib/validations';
import { siteOrigin } from '@/lib/site-metadata';

const APP_URL = siteOrigin();
const RESET_EXPIRY_HOURS = 1;

/**
 * POST /api/auth/forgot-password
 * Body: { email: string }
 * If user exists with a password (credentials account), creates reset token and sends email.
 * Always returns 200 with same message to avoid email enumeration.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const parsed = forgotPasswordSchema.safeParse(body);
    if (!parsed.success) {
      const first = parsed.error.errors[0];
      return NextResponse.json({ error: first?.message ?? 'Invalid input' }, { status: 400 });
    }
    const { email, client } = parsed.data;
    await dbConnect();
    const user = await User.findOne({ email: email.toLowerCase().trim() }).collation({
      locale: 'en',
      strength: 2,
    });
    const message = 'If an account exists with this email, you will receive a password reset link.';
    if (!user) {
      return NextResponse.json({ ok: true, message });
    }
    if (!user.password) {
      // OAuth-only account (e.g. Google sign-in) — there is no password to
      // reset. Tell the user how to sign in instead of staying silent.
      const { sendOAuthAccountEmail } = await import('@/lib/email');
      await sendOAuthAccountEmail(user.email, user.name).catch((e) =>
        console.error('[forgot-password] oauth notice failed:', e)
      );
      return NextResponse.json({ ok: true, message });
    }
    const passwordResetToken = crypto.randomBytes(32).toString('hex');
    const passwordResetExpires = new Date(Date.now() + RESET_EXPIRY_HOURS * 60 * 60 * 1000);
    user.passwordResetToken = passwordResetToken;
    user.passwordResetExpires = passwordResetExpires;
    await user.save();
    const appParam = client === 'app' ? '&app=1' : '';
    const resetUrl = `${APP_URL}/auth/reset-password?token=${encodeURIComponent(passwordResetToken)}${appParam}`;
    await sendPasswordResetEmail(user.email, user.name, resetUrl).catch((e) =>
      console.error('[forgot-password] send failed:', e)
    );
    return NextResponse.json({ ok: true, message });
  } catch (e) {
    console.error('[forgot-password]', e);
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 });
  }
}
