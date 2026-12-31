import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
const { addPayment, remit } = await import('../../../dist/modules/payments/service.js');
const { pool, redis } = await import('../../../dist/modules/auth/session.js');
const { withTenant } = await import('../../../dist/common/tenant/with-tenant.js');

test('payments cannot exceed the total, repeat, or cross businesses', async () => {
  const b = randomUUID();
  const tx = (fn: (db: any) => Promise<any>, id = b) => withTenant(pool, id, fn);
  const user = (await pool.query("INSERT INTO users (email,password_hash) VALUES ($1,'x') RETURNING id", [`${b}@e.com`])).rows[0].id;
  const one = async (sql: string, args: unknown[]) => (await tx((db) => db.query(sql, args))).rows[0];
  await one("INSERT INTO businesses (id,name,slug,country) VALUES ($1,'S',$2,'LB')", [b, b]);
  const c = await one("INSERT INTO customers (business_id,full_name,phone) VALUES ($1,'A','70000000') RETURNING id", [b]);
  const o = await one(`INSERT INTO orders (business_id,number,customer_id,currency,subtotal_minor,discount_minor,delivery_minor,total_minor,idempotency_key)
    VALUES ($1,1,$2,'USD',1000,0,0,1000,$3) RETURNING id`, [b, c.id, randomUUID()]);
  const pay = (amountMinor: number, key = randomUUID(), id = b) =>
    tx((db) => addPayment(db, id, user, o.id, { amountMinor, key, method: 'CASH_ON_DELIVERY', heldByCourier: true }), id);
  try {
    const key = randomUUID();
    await Promise.all([pay(600, key), pay(600, key)]);
    await assert.rejects(
      pay(700, key),
      /Idempotency key was already used/,
    );

    await assert.rejects(
      tx((db) => remit(db, randomUUID())),
      /Not Found/,
    );
    await assert.rejects(pay(500), /outside/);
    await assert.rejects(pay(-700), /outside/);
    await assert.rejects(pay(100, randomUUID(), randomUUID()), /Not Found/);
    await tx((db) => remit(db, o.id));
    const row = await one('SELECT count(*)::int n, count(remitted_at)::int r FROM payments', []);
    assert.deepEqual(row, { n: 1, r: 1 });
  } finally {
    await pool.end();
    await redis?.quit();
  }
});
