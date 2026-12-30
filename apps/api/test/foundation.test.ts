import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { withTenant } from '../src/common/tenant/with-tenant.ts';
import { hashPassword, verifyPassword, createToken, hashToken } from '../src/modules/auth/crypto.ts';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
after(() => pool.end());
const [a, b] = [randomUUID(), randomUUID()];
const create = (id: string) => withTenant(pool, id, (db) =>
  db.query("INSERT INTO businesses (id,name,slug,country) VALUES ($1,'Shop',$2,'LB')", [id, id]));

test('a business sees and changes only itself', async () => {
  await create(a); await create(b);
  await withTenant(pool, a, async (db) => {
    assert.deepEqual((await db.query('SELECT id FROM businesses')).rows, [{ id: a }]);
    assert.equal((await db.query("UPDATE businesses SET name='x' WHERE id=$1", [b])).rowCount, 0);
  });
});
test('writing into another business is rejected', async () => {
  await assert.rejects(withTenant(pool, a, (db) =>
    db.query("INSERT INTO audit_logs (business_id,action) VALUES ($1,'x')", [b])), /row-level security/);
});
test('no tenant context returns nothing, even on a reused connection', async () => {
  assert.equal((await pool.query('SELECT * FROM businesses')).rowCount, 0);
});
test('audit log cannot be deleted', async () => {
  await assert.rejects(withTenant(pool, a, (db) => db.query('DELETE FROM audit_logs')), /permission denied/);
});
test('passwords and tokens', async () => {
  const hash = await hashPassword('correct horse');
  assert.match(hash, /^\$argon2id\$/);
  assert.equal(await verifyPassword(hash, 'correct horse'), true);
  assert.equal(await verifyPassword(hash, 'wrong'), false);
  const t = createToken();
  assert.equal(hashToken(t.token), t.tokenHash);
});
