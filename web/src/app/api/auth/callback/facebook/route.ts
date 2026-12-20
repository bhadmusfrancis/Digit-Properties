import type { NextRequest } from 'next/server';
import NextAuth from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { handleMobileOAuthCallback, parseOAuthState } from '@/lib/mobile-oauth';

/**
 * The registered Facebook OAuth redirect URI is this NextAuth callback path.
 * Mobile sign-in reuses it (Meta only allows whitelisted redirect URIs):
 * requests whose `state` is a signed mobile OAuth state are finished here by
 * deep-linking back into the app; every other request is a normal web
 * sign-in and is handed to NextAuth unchanged.
 */
const nextAuthHandler = NextAuth(authOptions);

function delegateToNextAuth(req: NextRequest) {
  return nextAuthHandler(req, { params: { nextauth: ['callback', 'facebook'] } });
}

export async function GET(req: NextRequest) {
  const state = new URL(req.url).searchParams.get('state');
  const parsed = state ? parseOAuthState(state) : null;
  if (parsed && parsed.p === 'facebook') {
    return handleMobileOAuthCallback(req, 'facebook');
  }
  return delegateToNextAuth(req);
}

export async function POST(req: NextRequest) {
  return delegateToNextAuth(req);
}
