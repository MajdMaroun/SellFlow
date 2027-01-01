import type { Pool, PoolClient } from 'pg';

/** Runs fn inside a transaction scoped to one business. */
export async function withTenant<T>(
  pool: Pool,
  businessId: string,
  fn: (db: PoolClient) => Promise<T>,
): Promise<T> {
  const db = await pool.connect();
  let destroyClient = false;

  try {
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.business_id', $1, true)", [businessId]);

    const result = await fn(db);

    await db.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await db.query('ROLLBACK');
    } catch {
      // Do not return a potentially broken connection to the pool.
      destroyClient = true;
    }

    throw error;
  } finally {
    db.release(
      destroyClient ? new Error('Tenant transaction rollback failed') : undefined,
    );
  }
}