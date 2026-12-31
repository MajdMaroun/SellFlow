import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const { shareInvoice, readInvoice } =
  await import('../../../dist/modules/invoices/service.js');

const { pool, redis } =
  await import('../../../dist/modules/auth/session.js');

const { withTenant } =
  await import('../../../dist/common/tenant/with-tenant.js');

test('public invoices enforce token validity, expiration and tenant isolation', async () => {
  const businessId = randomUUID();
  const otherBusinessId = randomUUID();

  const tx = (id: string, fn: (db: any) => Promise<any>) =>
    withTenant(pool, id, fn);

  const expect404 = (promise: Promise<any>) =>
    assert.rejects(promise, (error: any) => error?.getStatus?.() === 404);

  try {
    const user = (
      await pool.query(
        "INSERT INTO users (email,password_hash) VALUES ($1,'x') RETURNING id",
        [`${businessId}@example.com`],
      )
    ).rows[0];

    const order = await tx(businessId, async (db) => {
      await db.query(
        "INSERT INTO businesses (id,name,slug,country) VALUES ($1,'Invoice Test',$2,'LB')",
        [businessId, businessId],
      );

      await db.query(
        "INSERT INTO customers (business_id,full_name,phone) VALUES ($1,'Test Customer','70000000')",
        [businessId],
      );

      const customer = (
        await db.query(
          'SELECT id FROM customers WHERE business_id=$1',
          [businessId],
        )
      ).rows[0];

      const result = await db.query(
        `INSERT INTO orders (
          business_id,number,customer_id,currency,
          subtotal_minor,discount_minor,delivery_minor,
          total_minor,idempotency_key
        )
        VALUES ($1,1,$2,'USD',1000,0,0,1000,$3)
        RETURNING id`,
        [businessId, customer.id, randomUUID()],
      );

      return result.rows[0];
    });

    await tx(otherBusinessId, async (db) => {
      await db.query(
        "INSERT INTO businesses (id,name,slug,country) VALUES ($1,'Other Business',$2,'LB')",
        [otherBusinessId, otherBusinessId],
      );
    });

    // Generate the first public invoice link.
    const first = await tx(businessId, (db) =>
      shareInvoice(db, businessId, order.id),
    );

    // The first link must work.
    const firstInvoice = await tx(businessId, (db) =>
      readInvoice(db, first.token),
    );

    assert.equal(firstInvoice.number, 1);
    assert.equal(firstInvoice.snapshot.total, 1000);

    // Invalid tokens must be rejected.
    await expect404(
      tx(businessId, (db) =>
        readInvoice(db, `${businessId}.${randomUUID()}`),
      ),
    );

    // Generate a replacement link.
    const second = await tx(businessId, (db) =>
      shareInvoice(db, businessId, order.id),
    );

    assert.notEqual(first.token, second.token);

    // Previous links must stop working.
    await expect404(
      tx(businessId, (db) =>
        readInvoice(db, first.token),
      ),
    );

    // Another business must not access this invoice.
    await expect404(
      tx(otherBusinessId, (db) =>
        readInvoice(db, second.token),
      ),
    );

    // The replacement link must work.
    const secondInvoice = await tx(businessId, (db) =>
      readInvoice(db, second.token),
    );

    assert.equal(secondInvoice.number, 1);

    // Expire the replacement token.
    await tx(businessId, (db) =>
      db.query(
        "UPDATE invoices SET expires_at = now() - interval '1 minute' WHERE order_id=$1",
        [order.id],
      ),
    );

    await expect404(
      tx(businessId, (db) =>
        readInvoice(db, second.token),
      ),
    );

  } finally {
    await pool.end();
    await redis?.quit();
  }
});