import dns from 'dns';
import mongoose from 'mongoose';
import { mongoUriForConnect, normalizeMongoUri } from '@/lib/mongo-uri';

// Hotspot/corporate DNS often fails Atlas SRV (_mongodb._tcp) lookups on Windows.
dns.setDefaultResultOrder('ipv4first');

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

declare global {
  // eslint-disable-next-line no-var
  var mongoose: MongooseCache | undefined;
}

const cached: MongooseCache = global.mongoose ?? { conn: null, promise: null };

if (process.env.NODE_ENV !== 'production') {
  global.mongoose = cached;
}

function requireMongoUri(): string {
  const uri = normalizeMongoUri(process.env.MONGODB_URI);
  if (!uri) {
    throw new Error(
      'MONGODB_URI is required and must start with mongodb:// or mongodb+srv:// (no wrapping quotes).'
    );
  }
  return uri;
}

/** Transient TLS/socket failures (Atlas alert 80, resets, timeouts) are worth retrying; auth errors are not. */
function isTransientConnectError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    /tlsv1|ssl routines|ssl3|internal error/i.test(msg) ||
    /MongoNetworkError|MongoPoolClearedError|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENETUNREACH|EAI_AGAIN|socket|timed? ?out/i.test(msg)
  );
}

const CONNECT_ROUNDS = 3;

async function attemptConnect(): Promise<typeof mongoose> {
  const rawUri = requireMongoUri();
  const directOverride = normalizeMongoUri(process.env.MONGODB_URI_DIRECT);
  const candidates = [
    directOverride,
    mongoUriForConnect(rawUri),
    rawUri,
  ].filter((u, i, arr): u is string => !!u && arr.indexOf(u) === i);

  // Default mongoose maxPoolSize is 100 sockets per process — far too many for
  // serverless (each warm function instance is a process) and unnecessary locally.
  const maxPoolSize = Math.max(1, parseInt(process.env.MONGODB_MAX_POOL_SIZE ?? '10', 10) || 10);

  let lastError: unknown;
  for (let round = 0; round < CONNECT_ROUNDS; round++) {
    for (const uri of candidates) {
      try {
        return await mongoose.connect(uri, {
          serverSelectionTimeoutMS: 30000,
          maxPoolSize,
          minPoolSize: 0,
        });
      } catch (err) {
        lastError = err;
        if (mongoose.connection.readyState !== 0) {
          await mongoose.disconnect().catch(() => {});
        }
        // Non-transient errors (bad credentials, etc.) won't heal on retry.
        if (!isTransientConnectError(err)) throw err;
      }
    }
    if (round < CONNECT_ROUNDS - 1) {
      await new Promise((r) => setTimeout(r, 500 * (round + 1)));
    }
  }
  throw lastError;
}

export async function dbConnect(): Promise<typeof mongoose> {
  if (cached.conn) return cached.conn;
  if (!cached.promise) {
    cached.promise = attemptConnect()
      .then((m) => {
        cached.conn = m;
        return m;
      })
      .catch((err) => {
        cached.promise = null;
        throw err;
      });
  }
  return cached.promise;
}
