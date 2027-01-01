import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const { authorize } = await import(
  '../../../dist/common/permissions/permissions.js'
);
const { pool, redis } = await import(
  '../../../dist/modules/auth/session.js'
);
const { withTenant } = await import(
  '../../../dist/common/tenant/with-tenant.js'
);

test('roles and membership are enforced', async () => {
  const business = randomUUID();

  const user = async () =>
    (
      await pool.query(
        "INSERT INTO users (email,password_hash) VALUES ($1,'x') RETURNING id",
        [`${randomUUID()}@example.com`],
      )
    ).rows[0].id;

  const [owner, employee, outsider] = await Promise.all([
    user(),
    user(),
    user(),
  ]);

  await withTenant(pool, business, async (db: any) => {
    await db.query(
      "INSERT INTO businesses (id,name,slug,country) VALUES ($1,'S',$2,'LB')",
      [business, business],
    );

    await db.query(
      "INSERT INTO memberships VALUES ($1,$2,'OWNER'),($1,$3,'EMPLOYEE')",
      [business, owner, employee],
    );
  });

  const run = (id: string, permission: string) =>
    authorize(id, business, permission, async () => true);

  try {
    // Verify role permissions.
    assert.equal(await run(owner, 'business.update'), true);
    assert.equal(await run(employee, 'business.read'), true);

    await assert.rejects(
      run(employee, 'business.update'),
      /Forbidden/,
    );

    await assert.rejects(
      run(outsider, 'business.read'),
      /Forbidden/,
    );

    // Verify failed authorized operations roll back their changes.
    await assert.rejects(
      authorize(owner, business, 'business.update', async (db: any) => {
        await db.query(
          'UPDATE businesses SET name=$1 WHERE id=$2',
          ['Should Roll Back', business],
        );

        await db.query('SELECT 1 / 0');
      }),
      /division by zero/,
    );

    // Verify the original business name was preserved.
    const businessName = await withTenant(
      pool,
      business,
      async (db: any) =>
        (
          await db.query(
            'SELECT name FROM businesses WHERE id=$1',
            [business],
          )
        ).rows[0].name,
    );

    assert.equal(businessName, 'S');
  } finally {
    await pool.end();
    await redis?.quit();
  }
});