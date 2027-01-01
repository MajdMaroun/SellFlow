import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
const { createOrder, transition } = await import('../../../dist/modules/orders/service.js');
const { pool, redis } = await import('../../../dist/modules/auth/session.js');
const { withTenant } = await import('../../../dist/common/tenant/with-tenant.js');

test('order totals and stock movement rules', async () => {
  const b = randomUUID();
  const tx = (fn: (db: any) => Promise<any>) => withTenant(pool, b, fn);
  const user = (await pool.query("INSERT INTO users (email,password_hash) VALUES ($1,'x') RETURNING id", [`${b}@e.com`])).rows[0].id;
  const one = async (sql: string, args: unknown[] = []) => (await tx((db) => db.query(sql, args))).rows[0];
  await one("INSERT INTO businesses (id,name,slug,country) VALUES ($1,'S',$2,'LB')", [b, b]);
  const c = await one("INSERT INTO customers (business_id,full_name,phone) VALUES ($1,'A','70000000') RETURNING id", [b]);
  const p = await one("INSERT INTO products (business_id,name) VALUES ($1,'Shirt') RETURNING id", [b]);
  const v = await one("INSERT INTO variants (business_id,product_id,sku,price_minor,on_hand) VALUES ($1,$2,'S',1000,5) RETURNING id", [b, p.id]);
  const order = (quantity: number, key = randomUUID()) => tx((db) => createOrder(db, b, user,
    { customerId: c.id, key, items: [{ variantId: v.id, quantity }], discountMinor: 500, deliveryMinor: 300, notes: '' }));
  const move = (id: string, to: string, restock = false) => tx((db) => transition(db, b, user, id, to, restock));
  const stock = () => one('SELECT on_hand, reserved FROM variants');
  try {
    const key = randomUUID();
    const [first, retry] = await Promise.all([order(3, key), order(3, key)]);
    assert.equal(first.id, retry.id);
    // Reusing a key with a different quantity must fail.
    await assert.rejects(
      order(2, key),
      /Idempotency key was already used for a different order/,
    );

    // Reusing a key with a different discount must fail.
    await assert.rejects(
      tx((db) =>
        createOrder(db, b, user, {
          customerId: c.id,
          key,
          items: [{ variantId: v.id, quantity: 3 }],
          discountMinor: 400,
          deliveryMinor: 300,
          notes: '',
        }),
      ),
      /Idempotency key was already used for a different order/,
    );
    assert.equal((await one('SELECT total_minor FROM orders')).total_minor, '2800');
    const second = await order(3);
    assert.equal(Number(second.number), Number(first.number) + 1);
    await Promise.all([move(first.id, 'CONFIRMED'), move(first.id, 'CONFIRMED')]);
    assert.deepEqual(await stock(), { on_hand: 5, reserved: 3 });
    await assert.rejects(move(second.id, 'CONFIRMED'), /available/);
    for (const s of ['PREPARING', 'READY', 'SHIPPED', 'DELIVERED']) await move(first.id, s);
    assert.deepEqual(await stock(), { on_hand: 2, reserved: 0 });
    await assert.rejects(move(first.id, 'CANCELLED'), /Cannot change/);
    await move(first.id, 'RETURNED', true);
    assert.deepEqual(await stock(), { on_hand: 5, reserved: 0 });
    await move(second.id, 'CONFIRMED'); await move(second.id, 'CANCELLED');
    assert.deepEqual(await stock(), { on_hand: 5, reserved: 0 });
    // Monetary calculations must remain exact above Number.MAX_SAFE_INTEGER.
    const expensive = await one(
      "INSERT INTO variants (business_id,product_id,sku,price_minor,on_hand) VALUES ($1,$2,'BIG',10000000000000,1) RETURNING id",
      [b, p.id],
    );

    const largeOrder = await tx((db) =>
      createOrder(db, b, user, {
        customerId: c.id,
        key: randomUUID(),
        items: [{ variantId: expensive.id, quantity: 1000 }],
        discountMinor: 0,
        deliveryMinor: 0,
        notes: '',
      }),
    );

    const largeTotal = await one(
      'SELECT total_minor FROM orders WHERE id=$1',
      [largeOrder.id],
    );

    assert.equal(largeTotal.total_minor, '10000000000000000');
  } finally {
    await pool.end();
    await redis?.quit();
  }
});
