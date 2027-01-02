import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.APP_ORIGIN = 'http://localhost:3000';
const { createApp } = await import('../../../dist/app.js');
const { mailer, pool, redis } = await import('../../../dist/modules/auth/session.js');

test('register, verify, log in, onboard, reset password', async () => {
  let token = '';
  mailer.send = async (_to: string, _kind: string, t: string) => { token = t; };
  const app = await createApp();
  await app.listen(0);
  const base = `${(await app.getUrl()).replace('[::1]', 'localhost')}/api/v1`;
  let cookie = '';
  const call = async (path: string, body?: object, origin = 'http://localhost:3000') => {
    const res = await fetch(base + path, {
      method: body ? 'POST' : 'GET', body: body && JSON.stringify(body),
      headers: { 'content-type': 'application/json', origin, cookie }
    });
    cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie;
    return res.status;
  };
  const who = { email: `t${Date.now()}@example.com`, password: 'a-long-password' };
  try {
    assert.equal(await call('/auth/register', who, 'https://evil.example'), 403);
    assert.equal(await call('/auth/register', who), 202);
    assert.equal(await call('/auth/login', who), 401);
    const verification = token;
    assert.equal(await call('/auth/verify-email', { token: verification }), 204);
    assert.equal(await call('/auth/verify-email', { token: verification }), 400);
    assert.equal(await call('/auth/login', who), 204);
    assert.equal(await call('/businesses', { name: 'My Shop', country: 'LB', currency: 'USD', locale: 'ar' }), 201);
    assert.equal(await call('/auth/forgot-password', { email: who.email }), 202);
    assert.equal(
      await call('/auth/reset-password', {
        token,
        password: 'another-long-one',
        confirmPassword: 'another-long-one',
      }),
      204,
    );
    assert.equal(await call('/auth/me'), 401);
  } finally {
    await app.close();
    await pool.end();
    await redis?.quit();
  }
});
