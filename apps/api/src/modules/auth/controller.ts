import 'reflect-metadata';
import {
  BadRequestException, Body, Controller, Get, Patch, HttpCode, Post,
  Req, Res, UnauthorizedException, ConflictException,
} from '@nestjs/common';
import { randomBytes, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { createToken, hashPassword, hashToken, verifyPassword } from './crypto.js';
import { currentUser, mailer, pool, rateLimit, sessionToken } from './session.js';
import { authorize } from '../../common/permissions/permissions.js';
import { withTenant } from '../../common/tenant/with-tenant.js';

const email = z.string().trim().toLowerCase().email().max(254);
const password = z.string().min(10).max(128);
const Credentials = z.object({ email, password });
const Token = z.object({ token: z.string().min(20).max(100) });
const Business = z.object({
  name: z.string().trim().min(2).max(80),
  category: z.string().max(40).optional(),
  country: z.string().regex(/^[A-Z]{2}$/),
  currency: z.enum(['USD', 'LBP']),
  locale: z.enum(['en', 'ar']),
  contactPhone: z.string().max(30).optional(),
});

function parse<T extends z.ZodTypeAny>(schema: T, body: unknown): z.infer<T> {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new BadRequestException(
      result.error.issues.map((i) => `${i.path}: ${i.message}`),
    );
  }
  return result.data;
}

const dummyHash = hashPassword(randomUUID());

async function authTransaction<T>(
  fn: (db: PoolClient) => Promise<T>,
): Promise<T> {
  const db = await pool.connect();
  let destroyClient = false;

  try {
    await db.query('BEGIN');

    const result = await fn(db);

    await db.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await db.query('ROLLBACK');
    } catch {
      destroyClient = true;
    }

    throw error;
  } finally {
    db.release(
      destroyClient
        ? new Error('Auth transaction rollback failed')
        : undefined,
    );
  }
}

async function sendToken(
  userId: string,
  to: string,
  type: 'VERIFY_EMAIL' | 'RESET_PASSWORD',
) {
  const { token, tokenHash } = createToken();

  await pool.query(
    `INSERT INTO auth_tokens (token_hash, user_id, type, expires_at)
     VALUES ($1, $2, $3, now() + interval '1 hour')`,
    [tokenHash, userId, type],
  );

  try {
    await mailer.send(to, type, token);
  } catch (error) {
    try {
      // Invalidate the failed token without requiring DELETE permission.
      await pool.query(
        `UPDATE auth_tokens
         SET used_at = now()
         WHERE token_hash = $1 AND used_at IS NULL`,
        [tokenHash],
      );
    } catch (cleanupError) {
      console.error('Failed to invalidate undelivered auth token:', {
        type,
        error: cleanupError instanceof Error
          ? cleanupError.message
          : 'Unknown cleanup error',
      });
    }

    // Log the delivery failure without exposing account existence to the caller.
    console.error('Transactional email delivery failed:', {
      type,
      error: error instanceof Error ? error.message : 'Unknown email error',
    });

    return;
  }

  // Invalidate previous links only after the new email was sent successfully.
  await pool.query(
    `UPDATE auth_tokens
     SET used_at = now()
     WHERE user_id = $1
       AND type = $2
       AND token_hash <> $3
       AND used_at IS NULL`,
    [userId, type, tokenHash],
  );
}

async function useToken(
  db: PoolClient,
  token: string,
  type: string,
): Promise<string> {
  const { rows } = await db.query(
    `UPDATE auth_tokens
     SET used_at = now()
     WHERE token_hash=$1
       AND type=$2
       AND used_at IS NULL
       AND expires_at > now()
     RETURNING user_id`,
    [hashToken(token), type],
  );

  if (!rows[0]) {
    throw new BadRequestException('Link is invalid or expired');
  }

  return rows[0].user_id;
}

const cookie = {
  httpOnly: true,
  sameSite: 'lax' as const,
  path: '/',
  secure: process.env.NODE_ENV !== 'development',
};

@Controller('api/v1')
export class AppController {
  @Post('auth/register')
  @HttpCode(202)
  async register(@Body() body: unknown, @Req() req: Request) {
    await rateLimit(`register:${req.ip}`);
    const data = parse(Credentials, body);

    const { rows } = await pool.query(
      `INSERT INTO users (email,password_hash)
       VALUES ($1,$2)
       ON CONFLICT (email) DO NOTHING
       RETURNING id`,
      [data.email, await hashPassword(data.password)],
    );

    if (rows[0]) {
      await sendToken(rows[0].id, data.email, 'VERIFY_EMAIL');
    }

    return { message: 'Check your email' };
  }

  @Post('auth/verify-email')
  @HttpCode(204)
  async verify(@Body() body: unknown) {
    const token = parse(Token, body).token;

    await authTransaction(async (db) => {
      const id = await useToken(db, token, 'VERIFY_EMAIL');

      await db.query(
        `UPDATE users
       SET email_verified_at = now()
       WHERE id = $1
         AND email_verified_at IS NULL`,
        [id],
      );
    });
  }

  @Post('auth/resend-verification')
  @HttpCode(202)
  async resend(@Body() body: unknown, @Req() req: Request) {
    const data = parse(z.object({ email }), body);

    await rateLimit(`resend:${req.ip}`);
    await rateLimit(`resend:${data.email}`, 3);

    const { rows } = await pool.query(
      'SELECT id FROM users WHERE email=$1 AND email_verified_at IS NULL',
      [data.email],
    );

    if (rows[0]) {
      await sendToken(rows[0].id, data.email, 'VERIFY_EMAIL');
    }

    return { message: 'Check your email' };
  }

  @Post('auth/login')
  @HttpCode(204)
  async login(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const data = parse(Credentials, body);

    await rateLimit(`login:${req.ip}`, 30);
    await rateLimit(`login:${data.email}`);

    const { rows } = await pool.query(
      'SELECT * FROM users WHERE email=$1',
      [data.email],
    );

    const valid = await verifyPassword(
      rows[0]?.password_hash ?? (await dummyHash),
      data.password,
    );

    if (!valid || !rows[0]?.email_verified_at) {
      throw new UnauthorizedException('Invalid login or unverified email');
    }

    const { token, tokenHash } = createToken();

    await pool.query(
      `INSERT INTO sessions (token_hash,user_id,expires_at)
       VALUES ($1,$2, now() + interval '7 days')`,
      [tokenHash, rows[0].id],
    );

    res.cookie('sid', token, { ...cookie, maxAge: 7 * 86_400_000 });
  }

  @Post('auth/logout')
  @HttpCode(204)
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    await pool.query(
      'UPDATE sessions SET revoked_at = now() WHERE token_hash=$1',
      [hashToken(sessionToken(req) ?? '')],
    );

    res.clearCookie('sid', cookie);
  }

  @Get('auth/me')
  me(@Req() req: Request) {
    return currentUser(req);
  }

  @Post('auth/forgot-password')
  @HttpCode(202)
  async forgot(@Body() body: unknown, @Req() req: Request) {
    const data = parse(z.object({ email }), body);

    await rateLimit(`forgot:${req.ip}`);
    await rateLimit(`forgot:${data.email}`, 3);

    const { rows } = await pool.query(
      'SELECT id FROM users WHERE email=$1',
      [data.email],
    );

    if (rows[0]) {
      await sendToken(rows[0].id, data.email, 'RESET_PASSWORD');
    }

    return { message: 'Check your email' };
  }

  @Post('auth/reset-password')
  @HttpCode(204)
  async reset(@Body() body: unknown) {
    const data = parse(
      Token.extend({
        password,
        confirmPassword: password,
      }).refine(
        (value) => value.password === value.confirmPassword,
        {
          message: 'Passwords do not match',
          path: ['confirmPassword'],
        },
      ),
      body,
    );
    const passwordHash = await hashPassword(data.password);

    await authTransaction(async (db) => {
      const id = await useToken(db, data.token, 'RESET_PASSWORD');

      await db.query(
        'UPDATE users SET password_hash=$2 WHERE id=$1',
        [id, passwordHash],
      );

      await db.query(
        `UPDATE sessions
         SET revoked_at = now()
         WHERE user_id=$1 AND revoked_at IS NULL`,
        [id],
      );

      await db.query(
        `UPDATE auth_tokens
         SET used_at = now()
         WHERE user_id=$1 AND used_at IS NULL`,
        [id],
      );
    });
  }

  @Get('businesses')
  async myBusinesses(@Req() req: Request) {
    const user = await currentUser(req);
    const db = await pool.connect();
    let destroyClient = false;

    try {
      await db.query('BEGIN');

      await db.query(
        "SELECT set_config('app.user_id', $1, true)",
        [user.id],
      );

      const { rows } = await db.query(
        'SELECT business_id AS id, role FROM memberships WHERE user_id=$1',
        [user.id],
      );

      await db.query('COMMIT');
      return rows;
    } catch (error) {
      try {
        await db.query('ROLLBACK');
      } catch {
        destroyClient = true;
      }

      throw error;
    } finally {
      db.release(
        destroyClient
          ? new Error('Business lookup rollback failed')
          : undefined,
      );
    }
  }

  @Post('businesses')
  async createBusiness(@Body() body: unknown, @Req() req: Request) {
    const user = await currentUser(req);

    await rateLimit(`business:${user.id}`, 3);

    const d = parse(Business, body);
    const id = randomUUID();

    const slug = `${d.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'store'}-${randomBytes(3).toString('hex')}`;

    await withTenant(pool, id, async (db) => {
      await db.query(
        `INSERT INTO businesses
         (id,name,slug,category,country,currency,locale,contact_phone)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [id, d.name, slug, d.category, d.country, d.currency, d.locale, d.contactPhone],
      );

      await db.query(
        `INSERT INTO memberships VALUES ($1,$2,'OWNER')`,
        [id, user.id],
      );

      await db.query(
        `INSERT INTO audit_logs (business_id,actor_id,action)
         VALUES ($1,$2,'business.created')`,
        [id, user.id],
      );
    }).catch((e) => {
      if (e.code === '23505') throw new ConflictException();
      throw e;
    });

    return { id, slug };
  }

  @Get('business')
  async getBusiness(@Req() req: Request) {
    const user = await currentUser(req);

    return authorize(
      user.id,
      req.headers['x-business-id'],
      'business.read',
      async (db, id) =>
        (await db.query(
          'SELECT id,name,slug,country,currency,locale FROM businesses WHERE id=$1',
          [id],
        )).rows[0],
    );
  }

  @Patch('business')
  @HttpCode(204)
  async updateBusiness(@Body() body: unknown, @Req() req: Request) {
    const user = await currentUser(req);
    const { name } = parse(Business.pick({ name: true }), body);

    await authorize(
      user.id,
      req.headers['x-business-id'],
      'business.update',
      async (db, id) => {
        await db.query(
          'UPDATE businesses SET name=$2 WHERE id=$1',
          [id, name],
        );

        await db.query(
          `INSERT INTO audit_logs (business_id,actor_id,action)
           VALUES ($1,$2,'business.updated')`,
          [id, user.id],
        );
      },
    );
  }
}