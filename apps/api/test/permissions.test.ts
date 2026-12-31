import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const { authorize } = await import('../../../dist/common/permissions/permissions.js');
const { pool, redis } = await import('../../../dist/modules/auth/session.js');
const { withTenant } = await import('../../../dist/common/tenant/with-tenant.js');

test('roles and membership are enforced', async () => {
  const business = randomUUID();
  const user = async () => (await pool.query("INSERT INTO users (email,password_hash) VALUES ($1,'x') RETURNING id", [`${randomUUID()}@example.com`])).rows[0].id;
  const [owner, employee, outsider] = [await user(), await user(), await user()];
  await withTenant(pool, business, async (db: any) => {
    await db.query("INSERT INTO businesses (id,name,slug,country) VALUES ($1,'S',$2,'LB')", [business, business]);
    await db.query("INSERT INTO memberships VALUES ($1,$2,'OWNER'),($1,$3,'EMPLOYEE')", [business, owner, employee]);
  });
  const run = (id: string, p: string) => authorize(id, business, p, async () => true);
  try {
    assert.equal(await run(owner, 'business.update'), true);
    assert.equal(await run(employee, 'business.read'), true);
    await assert.rejects(run(employee, 'business.update'), /Forbidden/);
    await assert.rejects(run(outsider, 'business.read'), /Forbidden/);
  } finally {
    await pool.end();
    await redis?.quit();
  }
});
