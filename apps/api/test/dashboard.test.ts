import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
const { dashboard } = await import('../../../dist/modules/dashboard/service.js');
const { createOrder, transition } = await import('../../../dist/modules/orders/service.js');
const { pool, redis } = await import('../../../dist/modules/auth/session.js');
const { withTenant } = await import('../../../dist/common/tenant/with-tenant.js');

test('dashboard counts only shipped sales and hides money from employees', async () => {
  const b = randomUUID();
  const tx = (fn: (db: any) => Promise<any>) => withTenant(pool, b, fn);
  const user = (await pool.query("INSERT INTO users (email,password_hash) VALUES ($1,'x') RETURNING id", [`${b}@e.com`])).rows[0].id;
  const one = async (sql: string, args: unknown[]) => (await tx((db) => db.query(sql, args))).rows[0];
  await one("INSERT INTO businesses (id,name,slug,country) VALUES ($1,'S',$2,'LB')", [b, b]);
  const c = await one("INSERT INTO customers (business_id,full_name,phone) VALUES ($1,'A','70000000') RETURNING id", [b]);
  const p = await one("INSERT INTO products (business_id,name) VALUES ($1,'Shirt') RETURNING id", [b]);
  const v = await one("INSERT INTO variants (business_id,product_id,sku,price_minor,on_hand) VALUES ($1,$2,'S',1000,9) RETURNING id", [b, p.id]);
  const order = () => tx((db) => createOrder(db, b, user, { customerId: c.id, key: randomUUID(), items: [{ variantId: v.id, quantity: 2 }], discountMinor: 100, deliveryMinor: 500, notes: '' }));
  try {
    const sold = await order(); await order();
    for (const s of ['CONFIRMED', 'PREPARING', 'READY', 'DELIVERED']) await tx((db) => transition(db, b, user, sold.id, s));
    const full = await tx((db) => dashboard(db, undefined, undefined, 1, true));
    assert.equal(full.netSales, 1900);
    assert.deepEqual(full.best, [{ name: 'Shirt', quantity: 2 }]);
    const old = await tx((db) => dashboard(db, '2020-01-01', '2020-01-31', 30, true));
    assert.equal(old.netSales, 0);
    assert.equal('netSales' in (await tx((db) => dashboard(db, undefined, undefined, 1, false))), false);
  } finally {
    await pool.end();
    await redis?.quit();
  }
});
