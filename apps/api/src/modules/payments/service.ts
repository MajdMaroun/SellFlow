import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';

export async function addPayment(
  db: PoolClient,
  businessId: string,
  userId: string,
  orderId: string,
  p: {
    amountMinor: number;
    method: string;
    heldByCourier: boolean;
    key: string;
  },
) {
  // Serialize requests using the same key within this business.
  await db.query(
    'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
    [`${businessId}:${p.key}`],
  );

  // A retry must match the original payment.
  const prior = (
    await db.query(
      `SELECT order_id, amount_minor, method, held_by_courier
       FROM payments
       WHERE business_id=$1 AND idempotency_key=$2`,
      [businessId, p.key],
    )
  ).rows[0];

  if (prior) {
    const matches =
      prior.order_id === orderId &&
      BigInt(prior.amount_minor) === BigInt(p.amountMinor) &&
      prior.method === p.method &&
      prior.held_by_courier === (p.heldByCourier && p.amountMinor > 0);

    if (!matches) {
      throw new BadRequestException(
        'Idempotency key was already used for a different payment',
      );
    }

    return;
  }

  const order = (
    await db.query(
      'SELECT total_minor, status FROM orders WHERE id=$1 FOR UPDATE',
      [orderId],
    )
  ).rows[0];

  if (!order) throw new NotFoundException();

  if (
    p.amountMinor > 0 &&
    ['CANCELLED', 'RETURNED'].includes(order.status)
  ) {
    throw new BadRequestException('Order is closed');
  }

  // PostgreSQL BIGINT/NUMERIC values are handled as exact integers.
  const paidRow = (
    await db.query(
      'SELECT coalesce(sum(amount_minor),0)::text AS paid FROM payments WHERE order_id=$1',
      [orderId],
    )
  ).rows[0];

  const paid = BigInt(paidRow.paid);
  const amount = BigInt(p.amountMinor);
  const total = BigInt(order.total_minor);

  const after = paid + amount;

  if (after < 0n || after > total) {
    throw new BadRequestException(
      'Amount is outside what is owed or paid',
    );
  }

  await db.query(
    `INSERT INTO payments (
       business_id, order_id, amount_minor, method,
       held_by_courier, user_id, idempotency_key
     )
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [
      businessId,
      orderId,
      p.amountMinor,
      p.method,
      p.heldByCourier && p.amountMinor > 0,
      userId,
      p.key,
    ],
  );
}

/** Marks courier-held money on an order as received by the business. */
export async function remit(db: PoolClient, orderId: string) {
  const order = (
    await db.query(
      'SELECT id FROM orders WHERE id=$1 FOR UPDATE',
      [orderId],
    )
  ).rows[0];

  if (!order) throw new NotFoundException();

  return db.query(
    `UPDATE payments
     SET remitted_at=now()
     WHERE order_id=$1
       AND held_by_courier
       AND remitted_at IS NULL`,
    [orderId],
  );
}