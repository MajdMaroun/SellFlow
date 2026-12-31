import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const { adjustStock } = await import('../../../dist/modules/products/stock.js');
const { pool, redis } = await import('../../../dist/modules/auth/session.js');
const { withTenant } = await import('../../../dist/common/tenant/with-tenant.js');

test('concurrent stock changes stay correct and isolated', async () => {
  const [business, other] = [randomUUID(), randomUUID()];
  const user = (await pool.query("INSERT INTO users (email,password_hash) VALUES ($1,'x') RETURNING id", [`${randomUUID()}@e.com`])).rows[0].id;
  const tenant = (id: string, fn: (db: any) => Promise<any>) => withTenant(pool, id, fn);
  for (const id of [business, other]) await tenant(id, (db) => db.query("INSERT INTO businesses (id,name,slug,country) VALUES ($1,'S',$2,'LB')", [id, id]));
  const variantId = await tenant(business, async (db) => {
    const p = (await db.query("INSERT INTO products (business_id,name) VALUES ($1,'Shirt') RETURNING id", [business])).rows[0].id;
    return (await db.query("INSERT INTO variants (business_id,product_id,sku,price_minor,on_hand) VALUES ($1,$2,'S1',100,10) RETURNING id", [business, p])).rows[0].id;
  });
  const change = (n: number, key = randomUUID(), id = business) =>
    tenant(id, (db) => adjustStock(db, id, user, { variantId, change: n, reason: 'test', key }));
  const onHand = async () => (await tenant(business, (db) => db.query('SELECT on_hand FROM variants'))).rows[0].on_hand;
  try {
    const results = await Promise.allSettled(Array.from({ length: 30 }, () => change(-1)));
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 10);
    assert.equal(await onHand(), 0);
    const key = randomUUID();
    await Promise.all([change(5, key), change(5, key), change(5, key)]);
    assert.equal(await onHand(), 5);
    await assert.rejects(change(-1, randomUUID(), other), /Not Found/);
  } finally {
    await pool.end();
    await redis?.quit();
  }
});
