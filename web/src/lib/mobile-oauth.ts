import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db';
import User from '@/models/User';
import { USER_ROLES } from '@/lib/constants';
import { signToken } from '@/lib/auth-token';

const STATE_TTL_MS = 10 * 60 * 1000;

export type MobileOAuthProvider = 'google' | 'facebook';

type StatePayload = {
  p: MobileOAuthProvider;
  r: string;
  e: number;
  n: string;
};

function stateSecret(): string {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error('NEXTAUTH_SECRET is required');
  return secret;
}

export function getAppOrigin(req: Request): string {
  try {
    const u = new URL(req.url);
    if (/digitproperties\.com$/i.test(u.hostname)) return u.origin;
  } catch {
    /* fall through */
  }
  const env = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL;
  if (env) return env.replace(/\/$/, '');
  return 'https://www.digitproperties.com';
}

/**
 * Redirect URI sent to Google/Facebook. Must be registered in the provider console —
 * the NextAuth callback path `/api/auth/callback/{provider}` is already registered
 * (the custom `/api/auth/mobile-oauth/callback` is not, and Google rejects it with
 * redirect_uri_mismatch). The provider redirects the browser to that path where a
 * dedicated route intercepts mobile states and delegates web sign-ins to NextAuth.
 */
export function mobileOAuthCallbackUrl(origin: string, provider: MobileOAuthProvider): string {
  return `${origin.replace(/\/$/, '')}/api/auth/callback/${provider}`;
}

/** Only allow returning into the Digit Properties app scheme. */
export function isAllowedMobileRedirect(redirectUri: string): boolean {
  try {
    const u = new URL(redirectUri);
    return u.protocol === 'digitproperties:';
  } catch {
    return false;
  }
}

export function createOAuthState(provider: MobileOAuthProvider, redirectUri: string): string {
  const payload: StatePayload = {
    p: provider,
    r: redirectUri,
    e: Date.now() + STATE_TTL_MS,
    n: randomBytes(8).toString('hex'),
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = createHmac('sha256', stateSecret()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function parseOAuthState(state: string): StatePayload | null {
  try {
    const [body, sig] = state.split('.');
    if (!body || !sig) return null;
    const expected = createHmac('sha256', stateSecret()).update(body).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as StatePayload;
    if (!payload?.p || !payload?.r || !payload?.e) return null;
    if (payload.e < Date.now()) return null;
    if (!isAllowedMobileRedirect(payload.r)) return null;
    if (payload.p !== 'google' && payload.p !== 'facebook') return null;
    return payload;
  } catch {
    return null;
  }
}

export async function upsertSocialUser(email: string, name: string) {
  await dbConnect();
  let user = await User.findOne({ email });
  if (!user) {
    user = await User.create({
      email,
      name: name || email.split('@')[0],
      role: USER_ROLES.GUEST,
      verifiedAt: new Date(),
    });
  } else if (!user.verifiedAt) {
    user.verifiedAt = new Date();
    await user.save();
  }
  const role = user.role ?? USER_ROLES.GUEST;
  const token = signToken({
    id: user._id.toString(),
    email: user.email,
    name: user.name,
    role,
  });
  return {
    token,
    user: {
      id: user._id.toString(),
      email: user.email,
      name: user.name,
      role,
    },
  };
}

export function buildAppDeepLink(
  redirectUri: string,
  result: { token: string; user: { id: string; email: string; name: string; role: string } }
): string {
  const u = new URL(redirectUri);
  u.searchParams.set('token', result.token);
  u.searchParams.set('user', Buffer.from(JSON.stringify(result.user)).toString('base64url'));
  return u.toString();
}

export function buildAppErrorDeepLink(redirectUri: string, error: string): string {
  const u = new URL(redirectUri);
  u.searchParams.set('error', error);
  return u.toString();
}

async function exchangeGoogleCode(code: string, redirectUri: string) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error('Google OAuth not configured');

  const body = new URLSearchParams({
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
  });
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!tokenRes.ok) throw new Error('Google token exchange failed');
  const tokenData = (await tokenRes.json()) as { access_token?: string; id_token?: string };
  if (!tokenData.access_token) throw new Error('Google access token missing');

  const profileRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  if (!profileRes.ok) throw new Error('Google profile fetch failed');
  const profile = (await profileRes.json()) as { email?: string; name?: string };
  if (!profile.email) throw new Error('Google email required');
  return {
    email: profile.email,
    name: profile.name || profile.email.split('@')[0],
  };
}

async function exchangeFacebookCode(code: string, redirectUri: string) {
  const clientId = process.env.FACEBOOK_CLIENT_ID;
  const clientSecret = process.env.FACEBOOK_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error('Facebook OAuth not configured');

  const tokenUrl = new URL('https://graph.facebook.com/v18.0/oauth/access_token');
  tokenUrl.searchParams.set('client_id', clientId);
  tokenUrl.searchParams.set('client_secret', clientSecret);
  tokenUrl.searchParams.set('redirect_uri', redirectUri);
  tokenUrl.searchParams.set('code', code);
  const tokenRes = await fetch(tokenUrl.toString());
  if (!tokenRes.ok) throw new Error('Facebook token exchange failed');
  const tokenData = (await tokenRes.json()) as { access_token?: string };
  if (!tokenData.access_token) throw new Error('Facebook access token missing');

  const profileRes = await fetch(
    `https://graph.facebook.com/me?fields=id,email,name&access_token=${encodeURIComponent(tokenData.access_token)}`
  );
  if (!profileRes.ok) throw new Error('Facebook profile fetch failed');
  const profile = (await profileRes.json()) as { email?: string; name?: string };
  if (!profile.email) throw new Error('Facebook email permission required');
  return {
    email: profile.email,
    name: profile.name || profile.email.split('@')[0],
  };
}

/**
 * Handles a provider redirect carrying a mobile OAuth state: exchanges the code
 * (the request's own origin + path is the redirect URI used at authorize time),
 * creates the app session, and 302s into the app deep link.
 * `expectedProvider` enforces the provider for routes pinned to one (e.g.
 * `/api/auth/callback/google`); omit it to take the provider from the state.
 */
export async function handleMobileOAuthCallback(
  req: Request,
  expectedProvider?: MobileOAuthProvider
): Promise<NextResponse> {
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const oauthError = url.searchParams.get('error');

  const parsed = state ? parseOAuthState(state) : null;
  const fallbackRedirect = 'digitproperties://auth/oauth';

  if (!parsed || (expectedProvider && parsed.p !== expectedProvider)) {
    return NextResponse.redirect(buildAppErrorDeepLink(fallbackRedirect, 'Invalid or expired sign-in session'));
  }

  if (oauthError || !code) {
    return NextResponse.redirect(
      buildAppErrorDeepLink(parsed.r, oauthError === 'access_denied' ? 'Sign-in cancelled' : 'Sign-in failed')
    );
  }

  // The provider sent the code to this exact URL — reusing it keeps the token
  // exchange redirect_uri identical to the one sent at authorize time.
  const redirectUri = `${getAppOrigin(req)}${url.pathname}`;

  try {
    const profile =
      parsed.p === 'google'
        ? await exchangeGoogleCode(code, redirectUri)
        : await exchangeFacebookCode(code, redirectUri);
    const session = await upsertSocialUser(profile.email, profile.name);
    return NextResponse.redirect(buildAppDeepLink(parsed.r, session));
  } catch (e) {
    console.error('[mobile-oauth/callback]', e);
    const message = e instanceof Error ? e.message : 'Social sign-in failed';
    return NextResponse.redirect(buildAppErrorDeepLink(parsed.r, message));
  }
}
