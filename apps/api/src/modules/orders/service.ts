import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';

export const next: Record<string, string[]> = {
  NEW: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PREPARING', 'CANCELLED'],
  PREPARING: ['READY', 'CANCELLED'],
  READY: ['SHIPPED', 'DELIVERED', 'CANCELLED'],
  SHIPPED: ['DELIVERED', 'RETURNED'],
  DELIVERED: ['RETURNED'],
  CANCELLED: [],
  RETURNED: [],
};

export type NewOrder = {
  customerId: string;
  items: { variantId: string; quantity: number }[];
  discountMinor: number;
  deliveryMinor: number;
  notes: string;
  key: string;
};

const history = (
  db: PoolClient,
  businessId: string,
  orderId: string,
  status: string,
  userId: string,
) =>
  db.query(
    'INSERT INTO order_history (business_id,order_id,status,user_id) VALUES ($1,$2,$3,$4)',
    [businessId, orderId, status, userId],
  );

/** Runs inside a tenant transaction. Prices always come from the database. */
export async function createOrder(
  db: PoolClient,
  businessId: string,
  userId: string,
  input: NewOrder,
) {
  // Serialize requests with the same idempotency key within this business.
  await db.query(
    'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
    [`${businessId}:${input.key}`],
  );

  // Return the original order before allocating another order number.
  const prior = await db.query(
    'SELECT id, number FROM orders WHERE business_id=$1 AND idempotency_key=$2',
    [businessId, input.key],
  );

  if (prior.rows[0]) {
    return prior.rows[0] as { id: string; number: number };
  }

  // Allocate a number only for a genuinely new order.
  const number = (
    await db.query(
      `INSERT INTO order_counters VALUES ($1,1)
       ON CONFLICT (business_id)
       DO UPDATE SET last = order_counters.last + 1
       RETURNING last`,
      [businessId],
    )
  ).rows[0].last;

  if (
    !(await db.query('SELECT 1 FROM customers WHERE id=$1', [
      input.customerId,
    ])).rowCount
  ) {
    throw new NotFoundException('Customer');
  }

  const lines = [];

  for (const item of input.items) {
    const v = (
      await db.query(
        `SELECT p.name || ' ' || v.label AS name, v.price_minor, v.cost_minor
         FROM variants v
         JOIN products p ON p.id = v.product_id
         WHERE v.id=$1 AND p.archived_at IS NULL`,
        [item.variantId],
      )
    ).rows[0];

    if (!v) {
      throw new NotFoundException('Product');
    }

    lines.push({ ...item, ...v });
  }

  const subtotal = lines.reduce(
    (sum, line) => sum + Number(line.price_minor) * line.quantity,
    0,
  );

  if (input.discountMinor > subtotal) {
    throw new BadRequestException('Discount exceeds subtotal');
  }

  const order = (
    await db.query(
      `INSERT INTO orders (
         business_id, number, customer_id, currency,
         subtotal_minor, discount_minor, delivery_minor,
         total_minor, notes, idempotency_key
       )
       SELECT $1,$2,$3,currency,$4,$5,$6,$7,$8,$9
       FROM businesses
       WHERE id=$1
       RETURNING id, number`,
      [
        businessId,
        number,
        input.customerId,
        subtotal,
        input.discountMinor,
        input.deliveryMinor,
        subtotal - input.discountMinor + input.deliveryMinor,
        input.notes,
        input.key,
      ],
    )
  ).rows[0];

  for (const line of lines) {
    await db.query(
      `INSERT INTO order_items (
         business_id, order_id, variant_id, name,
         price_minor, cost_minor, quantity
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        businessId,
        order.id,
        line.variantId,
        line.name.trim(),
        line.price_minor,
        line.cost_minor,
        line.quantity,
      ],
    );
  }

  await history(db, businessId, order.id, 'NEW', userId);

  return order as { id: string; number: number };
}

export async function transition(
  db: PoolClient,
  businessId: string,
  userId: string,
  orderId: string,
  to: string,
  restock = false,
) {
  const order = (
    await db.query('SELECT status FROM orders WHERE id=$1 FOR UPDATE', [
      orderId,
    ])
  ).rows[0];

  if (!order) {
    throw new NotFoundException();
  }

  const from: string = order.status;

  if (from === to) {
    return { status: to };
  }

  if (!next[from]!.includes(to)) {
    throw new BadRequestException(`Cannot change ${from} to ${to}`);
  }

  const held = ['CONFIRMED', 'PREPARING', 'READY'].includes(from);

  // Sorted by variant so two orders cannot deadlock.
  const items = (
    await db.query(
      `SELECT variant_id, sum(quantity)::int AS q
       FROM order_items
       WHERE order_id=$1
       GROUP BY variant_id
       ORDER BY variant_id`,
      [orderId],
    )
  ).rows;

  for (const { variant_id, q } of items) {
    let onHand = 0;
    let reserved = 0;

    if (to === 'CONFIRMED') {
      reserved = q;
    } else if (to === 'CANCELLED' && held) {
      reserved = -q;
    } else if (
      held &&
      (to === 'SHIPPED' || to === 'DELIVERED')
    ) {
      onHand = -q;
      reserved = -q;
    } else if (to === 'RETURNED' && restock) {
      onHand = q;
    }

    if (!onHand && !reserved) {
      continue;
    }

    const v = (
      await db.query(
        'SELECT on_hand, reserved FROM variants WHERE id=$1 FOR UPDATE',
        [variant_id],
      )
    ).rows[0];

    const after = {
      onHand: v.on_hand + onHand,
      reserved: v.reserved + reserved,
    };

    if (to === 'CONFIRMED' && after.reserved > after.onHand) {
      throw new BadRequestException('Not enough available stock');
    }

    await db.query(
      'UPDATE variants SET on_hand=$2, reserved=$3 WHERE id=$1',
      [variant_id, after.onHand, after.reserved],
    );

    await db.query(
      `INSERT INTO stock_movements (
         business_id, variant_id, previous_qty, new_qty,
         previous_reserved, new_reserved, order_id,
         reason, user_id, idempotency_key
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,gen_random_uuid())`,
      [
        businessId,
        variant_id,
        v.on_hand,
        after.onHand,
        v.reserved,
        after.reserved,
        orderId,
        `order ${to.toLowerCase()}`,
        userId,
      ],
    );
  }

  await db.query('UPDATE orders SET status=$2 WHERE id=$1', [
    orderId,
    to,
  ]);

  await history(db, businessId, orderId, to, userId);

  return { status: to };
}