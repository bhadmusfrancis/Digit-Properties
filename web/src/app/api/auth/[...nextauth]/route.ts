import NextAuth from 'next-auth';
import { NextResponse } from 'next/server';
import { authOptions } from '@/lib/auth-options';
import { consumeRateLimit } from '@/lib/rate-limit';

const handler = NextAuth(authOptions);

export async function GET(req: Request, ctx: unknown) {
  const { pathname } = new URL(req.url);
  if (pathname.endsWith('/session')) {
    // A request with no session cookie is anonymous by definition — return the
    // empty-session body directly so crawlers can't spin up the NextAuth handler.
    if (!/session-token/.test(req.headers.get('cookie') ?? '')) {
      return NextResponse.json(
        {},
        {
          headers: {
            'Cache-Control': 'private, no-cache, no-store',
            Pragma: 'no-cache',
            Expires: '0',
          },
        }
      );
    }
    const rl = consumeRateLimit(req, 'auth-session', { windowMs: 60_000, maxAttempts: 120 });
    if (!rl.allowed) {
      return NextResponse.json(
        {},
        { status: 429, headers: { 'Retry-After': String(rl.retryAfter ?? 60) } }
      );
    }
  }
  return handler(req as never, ctx as never);
}

export { handler as POST };
