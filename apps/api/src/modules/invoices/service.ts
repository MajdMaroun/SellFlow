import { NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { createToken, hashToken } from '../auth/crypto.js';

/** Issues the order's invoice once, then returns a new 30-day link token. Older links stop working. */
export async function shareInvoice(db: PoolClient, businessId: string, orderId: string) {
  const order = (await db.query('SELECT id FROM orders WHERE id=$1 FOR UPDATE', [orderId])).rows[0];
  if (!order) throw new NotFoundException();
  if (!(await db.query('SELECT 1 FROM invoices WHERE order_id=$1', [orderId])).rowCount) {
    const number = (await db.query(`INSERT INTO invoice_counters VALUES ($1,1) ON CONFLICT (business_id)
      DO UPDATE SET last = invoice_counters.last + 1 RETURNING last`, [businessId])).rows[0].last;
    await db.query(`INSERT INTO invoices (business_id,order_id,number,snapshot)
      SELECT o.business_id, o.id, $2, jsonb_build_object('business', b.name, 'businessPhone', b.contact_phone, 'customer', c.full_name, 'phone', c.phone,
        'currency', o.currency, 'subtotal', o.subtotal_minor, 'discount', o.discount_minor, 'delivery', o.delivery_minor, 'total', o.total_minor,
        'items', (SELECT jsonb_agg(jsonb_build_object('name', i.name, 'quantity', i.quantity, 'price', i.price_minor)) FROM order_items i WHERE i.order_id = o.id))
      FROM orders o JOIN businesses b ON b.id = o.business_id JOIN customers c ON c.id = o.customer_id WHERE o.id = $1`, [orderId, number]);
  }
  const { token } = createToken();
  const full = `${businessId}.${token}`; // names the tenant; the random part is the secret
  await db.query("UPDATE invoices SET token_hash=$2, expires_at=now() + interval '30 days' WHERE order_id=$1", [orderId, hashToken(full)]);
  return { token: full };
}

export async function readInvoice(db: PoolClient, token: string) {
  const { rows } = await db.query(`SELECT i.number, i.snapshot, i.created_at AS "issuedAt", o.status,
      (SELECT coalesce(sum(amount_minor),0)::float8 FROM payments p WHERE p.order_id = o.id) AS paid
    FROM invoices i JOIN orders o ON o.id = i.order_id WHERE i.token_hash=$1 AND i.expires_at > now()`, [hashToken(token)]);
  if (!rows[0]) throw new NotFoundException();
  return rows[0];
}
