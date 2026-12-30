import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';

export async function addPayment(db: PoolClient, businessId: string, userId: string, orderId: string,
  p: { amountMinor: number; method: string; heldByCourier: boolean; key: string }) {
  const order = (await db.query('SELECT total_minor, status FROM orders WHERE id=$1 FOR UPDATE', [orderId])).rows[0];
  if (!order) throw new NotFoundException();
  if ((await db.query('SELECT 1 FROM payments WHERE idempotency_key=$1', [p.key])).rowCount) return;
  if (p.amountMinor > 0 && ['CANCELLED', 'RETURNED'].includes(order.status)) throw new BadRequestException('Order is closed');
  const paid = Number((await db.query('SELECT coalesce(sum(amount_minor),0) s FROM payments WHERE order_id=$1', [orderId])).rows[0].s);
  const after = paid + p.amountMinor;
  if (after < 0 || after > Number(order.total_minor)) throw new BadRequestException('Amount is outside what is owed or paid');
  await db.query(`INSERT INTO payments (business_id,order_id,amount_minor,method,held_by_courier,user_id,idempotency_key)
    VALUES ($1,$2,$3,$4,$5,$6,$7)`, [businessId, orderId, p.amountMinor, p.method, p.heldByCourier && p.amountMinor > 0, userId, p.key]);
}
/** Marks courier-held money on an order as received by the business. */
export const remit = (db: PoolClient, orderId: string) =>
  db.query('UPDATE payments SET remitted_at=now() WHERE order_id=$1 AND held_by_courier AND remitted_at IS NULL', [orderId]);
