import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const { adjustStock } = await import('../../../dist/modules/products/stock.js');
const { pool, redis } = await import('../../../dist/modules/auth/session.js');
const { withTenant } = await import('../../../dist/common/tenant/with-tenant.js');

test('stock adjustments are concurrent, idempotent, and tenant-isolated', async () => {
  const [business, other] = [randomUUID(), randomUUID()];

  const user = (
    await pool.query(
      "INSERT INTO users (email,password_hash) VALUES ($1,'x') RETURNING id",
      [`${randomUUID()}@e.com`],
    )
  ).rows[0].id;

  const tenant = (id: string, fn: (db: any) => Promise<any>) =>
    withTenant(pool, id, fn);

  for (const id of [business, other]) {
    await tenant(id, (db) =>
      db.query(
        "INSERT INTO businesses (id,name,slug,country) VALUES ($1,'S',$2,'LB')",
        [id, id],
      ),
    );
  }

  const [variantId, secondVariantId] = await tenant(
    business,
    async (db) => {
      const p = (
        await db.query(
          "INSERT INTO products (business_id,name) VALUES ($1,'Shirt') RETURNING id",
          [business],
        )
      ).rows[0].id;

      const first = (
        await db.query(
          "INSERT INTO variants (business_id,product_id,sku,price_minor,on_hand) VALUES ($1,$2,'S1',100,10) RETURNING id",
          [business, p],
        )
      ).rows[0].id;

      const second = (
        await db.query(
          "INSERT INTO variants (business_id,product_id,sku,price_minor,on_hand) VALUES ($1,$2,'S2',100,10) RETURNING id",
          [business, p],
        )
      ).rows[0].id;

      return [first, second];
    },
  );

  const change = (
    n: number,
    key = randomUUID(),
    id = business,
    variant = variantId,
  ) =>
    tenant(id, (db) =>
      adjustStock(db, id, user, {
        variantId: variant,
        change: n,
        reason: 'test',
        key,
      }),
    );

  const onHand = async (variant = variantId) =>
    (
      await tenant(business, (db) =>
        db.query('SELECT on_hand FROM variants WHERE id=$1', [variant]),
      )
    ).rows[0].on_hand;

  try {
    // Concurrent independent adjustments must not oversell stock.
    const results = await Promise.allSettled(
      Array.from({ length: 30 }, () => change(-1)),
    );

    assert.equal(
      results.filter((r) => r.status === 'fulfilled').length,
      10,
    );
    assert.equal(await onHand(), 0);

    // Concurrent retries with the same key must apply only once.
    const key = randomUUID();

    const retries = await Promise.all([
      change(5, key),
      change(5, key),
      change(5, key),
    ]);

    assert.deepEqual(retries, [
      { onHand: 5 },
      { onHand: 5 },
      { onHand: 5 },
    ]);

    assert.equal(await onHand(), 5);

    const movementCount = await tenant(business, (db) =>
      db.query(
        'SELECT count(*)::int AS count FROM stock_movements WHERE business_id=$1 AND idempotency_key=$2',
        [business, key],
      ),
    );

    assert.equal(movementCount.rows[0].count, 1);

    // Reusing the key with a different quantity must fail.
    await assert.rejects(
      change(4, key),
      /Idempotency key was already used for a different adjustment/,
    );

    // Reusing the key with a different variant must fail.
    await assert.rejects(
      change(5, key, business, secondVariantId),
      /Idempotency key was already used for a different adjustment/,
    );

    assert.equal(await onHand(), 5);
    assert.equal(await onHand(secondVariantId), 10);

    // Zero adjustments must fail.
    await assert.rejects(
      change(0),
      /Stock adjustment cannot be zero/,
    );

    // A different tenant must not be able to access this variant.
    await assert.rejects(
      change(-1, randomUUID(), other),
      /Not Found/,
    );
  } finally {
    await pool.end();
    await redis?.quit();
  }
});