import { NextResponse } from 'next/server';
import {
  buildAppErrorDeepLink,
  handleMobileOAuthCallback,
  parseOAuthState,
} from '@/lib/mobile-oauth';

/**
 * Legacy mobile OAuth callback. New sign-ins are authorized against the
 * registered provider callback (`/api/auth/callback/{provider}`) and never
 * land here; this endpoint remains for any in-flight states authorized
 * against this URL and for consoles where it may be whitelisted.
 */
export async function GET(req: Request) {
  const state = new URL(req.url).searchParams.get('state');
  const parsed = state ? parseOAuthState(state) : null;
  if (!parsed) {
    return NextResponse.redirect(
      buildAppErrorDeepLink('digitproperties://auth/oauth', 'Invalid or expired sign-in session')
    );
  }
  return handleMobileOAuthCallback(req, parsed.p);
}
