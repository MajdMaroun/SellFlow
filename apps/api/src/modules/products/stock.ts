import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';

/** Must run inside a tenant transaction. The row lock makes concurrent changes queue up. */
export async function adjustStock(db: PoolClient, businessId: string, userId: string,
  input: { variantId: string; change: number; reason: string; key: string }) {
  const { rows } = await db.query('SELECT on_hand, reserved FROM variants WHERE id=$1 FOR UPDATE', [input.variantId]);
  if (!rows[0]) throw new NotFoundException();
  // Checked after the lock, so a simultaneous retry sees the first request's movement.
  const prior = await db.query('SELECT new_qty FROM stock_movements WHERE idempotency_key=$1', [input.key]);
  if (prior.rows[0]) return { onHand: prior.rows[0].new_qty as number };
  const onHand: number = rows[0].on_hand + input.change;
  if (onHand < rows[0].reserved) throw new BadRequestException('Not enough available stock');
  await db.query('UPDATE variants SET on_hand=$2 WHERE id=$1', [input.variantId, onHand]);
  await db.query(`INSERT INTO stock_movements (business_id,variant_id,previous_qty,new_qty,reason,user_id,idempotency_key)
    VALUES ($1,$2,$3,$4,$5,$6,$7)`, [businessId, input.variantId, rows[0].on_hand, onHand, input.reason, userId, input.key]);
  return { onHand };
}
