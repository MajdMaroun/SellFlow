import type { Pool, PoolClient } from 'pg';

/** Runs fn in a transaction limited to one business. Check membership before calling. */
export async function withTenant<T>(pool: Pool, businessId: string, fn: (db: PoolClient) => Promise<T>): Promise<T> {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.business_id', $1, true)", [businessId]);
    const result = await fn(db);
    await db.query('COMMIT');
    return result;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}
