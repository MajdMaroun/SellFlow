import { HttpException, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { Redis } from 'ioredis';
import pg from 'pg';
import { hashToken } from './crypto.js';

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL, max: Number(process.env.DB_POOL_SIZE ?? 20),
  connectionTimeoutMillis: 5000, statement_timeout: 10_000,
});
export const mailer = {
  async send(to: string, kind: string, token: string): Promise<void> {
    if (process.env.NODE_ENV !== 'development') throw new Error('No email provider configured');
    console.log(`[dev email] ${kind} for ${to}: ${token}`);
  },
};
export const sessionToken = (req: Request) => /(?:^|; )sid=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1];

export async function currentUser(req: Request): Promise<{ id: string; email: string }> {
  const { rows } = await pool.query(
    `SELECT u.id, u.email FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now()`,
    [hashToken(sessionToken(req) ?? '')]);
  if (!rows[0]) throw new UnauthorizedException();
  return rows[0];
}

// Redis shares limits between API instances. Without it (development), limits are per process.
export const redis = process.env.REDIS_URL ? new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: 1 }) : null;
const hits = new Map<string, { count: number; reset: number }>();
export async function rateLimit(key: string, max = 10, windowMs = 15 * 60_000) {
  let count: number;
  if (redis) {
    const reply = await redis.multi().set(`rl:${key}`, 0, 'PX', windowMs, 'NX').incr(`rl:${key}`).exec();
    count = Number(reply?.[1]?.[1]);
  } else {
    const now = Date.now();
    let entry = hits.get(key);
    if (!entry || entry.reset < now) hits.set(key, (entry = { count: 0, reset: now + windowMs }));
    count = ++entry.count;
  }
  if (count > max) throw new HttpException('Too many attempts', 429);
}
