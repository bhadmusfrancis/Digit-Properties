import type { NextRequest } from 'next/server';
import NextAuth from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { handleMobileOAuthCallback, parseOAuthState } from '@/lib/mobile-oauth';

/**
 * The registered Google OAuth redirect URI is this NextAuth callback path.
 * Mobile sign-in reuses it (Google rejects unregistered URIs with
 * redirect_uri_mismatch): requests whose `state` is a signed mobile OAuth
 * state are finished here by deep-linking back into the app; every other
 * request is a normal web sign-in and is handed to NextAuth unchanged.
 */
const nextAuthHandler = NextAuth(authOptions);

function delegateToNextAuth(req: NextRequest) {
  return nextAuthHandler(req, { params: { nextauth: ['callback', 'google'] } });
}

export async function GET(req: NextRequest) {
  const state = new URL(req.url).searchParams.get('state');
  const parsed = state ? parseOAuthState(state) : null;
  if (parsed && parsed.p === 'google') {
    return handleMobileOAuthCallback(req, 'google');
  }
  return delegateToNextAuth(req);
}

export async function POST(req: NextRequest) {
  return delegateToNextAuth(req);
}
