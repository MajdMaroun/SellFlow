import { HttpException, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { Redis } from 'ioredis';
import pg from 'pg';
import nodemailer from 'nodemailer';
import { BrevoClient } from '@getbrevo/brevo';
import { hashToken } from './crypto.js';

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: Number(process.env.DB_POOL_SIZE ?? 20),
  connectionTimeoutMillis: 5000,
  statement_timeout: 10_000,
});

const isDevelopment = process.env.NODE_ENV === 'development';

const brevoApiKey = process.env.BREVO_API_KEY;
const brevoSenderEmail = process.env.BREVO_SENDER_EMAIL;

const brevo = brevoApiKey
  ? new BrevoClient({
      apiKey: brevoApiKey,
      timeoutInSeconds: 15,
      maxRetries: 2,
    })
  : null;

const smtp = isDevelopment
  ? nodemailer.createTransport({
      host: process.env.MAIL_HOST ?? '127.0.0.1',
      port: Number(process.env.MAIL_PORT ?? 1025),
      secure: false,
    })
  : null;

export const mailer = {
  async send(to: string, kind: string, token: string): Promise<void> {
    const verification = kind === 'VERIFY_EMAIL';

    const subject = verification
      ? 'Verify your SellFlow email'
      : 'Reset your SellFlow password';

    const appOrigin = process.env.APP_ORIGIN;

    if (!appOrigin) {
      throw new Error('APP_ORIGIN is missing');
    }

    const origin = new URL(appOrigin);

    if (
      origin.protocol !== 'https:' &&
      !(isDevelopment && origin.hostname === 'localhost')
    ) {
      throw new Error('APP_ORIGIN must use HTTPS outside local development');
    }

    const actionUrl = new URL(
      verification ? '/en/verify' : '/en/reset',
      origin,
    );

    actionUrl.searchParams.set('token', token);

    const actionLabel = verification ? 'Verify Email' : 'Reset Password';

    const description = verification
      ? 'Please verify your email address to activate your account.'
      : 'You requested a password reset for your SellFlow account.';

    const textContent =
      `${subject}\n\n${description}\n\n` +
      `${actionLabel}: ${actionUrl.toString()}\n\n` +
      'This link expires in one hour.\n' +
      'If you did not request this, you can ignore this email.';

    const htmlContent = `
      <div style="font-family:Arial,sans-serif;max-width:500px;margin:auto">
        <h2>${subject}</h2>
        <p>${description}</p>
        <p>
          <a href="${actionUrl.toString()}"
             style="display:inline-block;padding:12px 24px;background:#2563eb;color:white;text-decoration:none;border-radius:6px">
            ${actionLabel}
          </a>
        </p>
        <p>This link expires in one hour.</p>
        <p>If you did not request this, you can ignore this email.</p>
        <p>— SellFlow</p>
      </div>
    `;

    if (isDevelopment) {
      if (!smtp) {
        throw new Error('Development SMTP is not configured');
      }

      const result = await smtp.sendMail({
        from: {
          name: process.env.BREVO_SENDER_NAME || 'SellFlow',
          address: process.env.MAIL_FROM ?? 'no-reply@sellflow.local',
        },
        to,
        subject,
        text: textContent,
        html: htmlContent,
      });

      console.log('Mailpit accepted email:', result.messageId);
      return;
    }

    if (!brevo || !brevoSenderEmail) {
      throw new Error('Brevo email configuration is missing');
    }

    const result = await brevo.transactionalEmails.sendTransacEmail({
      sender: {
        name: process.env.BREVO_SENDER_NAME || 'SellFlow',
        email: brevoSenderEmail,
      },
      to: [{ email: to }],
      subject,
      textContent,
      htmlContent,
    });

    console.log('Brevo accepted email:', result);
  },
};

export const sessionToken = (req: Request) =>
  /(?:^|; )sid=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1];

export async function currentUser(
  req: Request,
): Promise<{ id: string; email: string }> {
  const { rows } = await pool.query(
    `SELECT u.id, u.email
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1
       AND s.revoked_at IS NULL
       AND s.expires_at > now()`,
    [hashToken(sessionToken(req) ?? '')],
  );

  if (!rows[0]) throw new UnauthorizedException();

  return rows[0];
}

export const redis = process.env.REDIS_URL
  ? new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: 1 })
  : null;

const hits = new Map<string, { count: number; reset: number }>();

export async function rateLimit(
  key: string,
  max = 10,
  windowMs = 15 * 60_000,
) {
  let count: number;

  if (redis) {
    const reply = await redis
      .multi()
      .set(`rl:${key}`, 0, 'PX', windowMs, 'NX')
      .incr(`rl:${key}`)
      .exec();

    count = Number(reply?.[1]?.[1]);
  } else {
    const now = Date.now();
    let entry = hits.get(key);

    if (!entry || entry.reset < now) {
      hits.set(key, (entry = { count: 0, reset: now + windowMs }));
    }

    count = ++entry.count;
  }

  if (count > max) {
    throw new HttpException('Too many attempts', 429);
  }
}