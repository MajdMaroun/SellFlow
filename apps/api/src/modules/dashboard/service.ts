import type { PoolClient } from 'pg';

/** Dates are whole days in the business time zone. Money is omitted without permission. */
export async function dashboard(db: PoolClient, from: string | undefined, to: string | undefined, days: number, showMoney: boolean) {
  const { tz, currency, today } = (await db.query(`SELECT timezone tz, currency, to_char(now() AT TIME ZONE timezone,'YYYY-MM-DD') today FROM businesses`)).rows[0];
  const end = to ?? today;
  const start = from ?? new Date(Date.parse(end) - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  const range = [start, end, tz];
  const within = (column: string) => `${column} >= ($1::date)::timestamp AT TIME ZONE $3 AND ${column} < ($2::date + 1)::timestamp AT TIME ZONE $3`;
  // A sale counts on the day it first shipped or was handed over, unless later returned.
  const sold = `WITH sold AS (SELECT o.id, o.subtotal_minor - o.discount_minor AS net, min(h.created_at) AS at
    FROM orders o JOIN order_history h ON h.order_id = o.id AND h.status IN ('SHIPPED','DELIVERED')
    WHERE o.status IN ('SHIPPED','DELIVERED') GROUP BY o.id) `;
  const rows = async (sql: string, args: unknown[] = []) => (await db.query(sql, args)).rows;
  const statuses = await rows(`SELECT status, count(*)::int count FROM orders WHERE ${within('created_at')} GROUP BY status`, range);
  const stock = (await rows(`SELECT count(DISTINCT p.id)::int products, count(*) FILTER (WHERE v.on_hand - v.reserved <= v.low_stock_at)::int low
    FROM products p JOIN variants v ON v.product_id = p.id WHERE p.archived_at IS NULL`))[0];
  const best = await rows(`${sold} SELECT i.name, sum(i.quantity)::int quantity FROM sold s JOIN order_items i ON i.order_id = s.id
    WHERE ${within('s.at')} GROUP BY i.name ORDER BY quantity DESC, i.name LIMIT 5`, range);
  const recent = await rows(`SELECT o.number, o.status, c.full_name customer FROM orders o JOIN customers c ON c.id = o.customer_id ORDER BY o.number DESC LIMIT 5`);
  const base = { from: start, to: end, currency, statuses, ...stock, best, recent };
  if (!showMoney) return base;
  const daily = await rows(`${sold} SELECT to_char(at AT TIME ZONE $3,'YYYY-MM-DD') AS day, sum(net)::float8 net FROM sold WHERE ${within('at')} GROUP BY 1 ORDER BY 1`, range);
  const money = (await rows(`SELECT
      coalesce(sum(amount_minor) FILTER (WHERE (NOT held_by_courier AND ${within('created_at')}) OR (held_by_courier AND ${within('remitted_at')})),0)::float8 received,
      coalesce(sum(amount_minor) FILTER (WHERE held_by_courier AND remitted_at IS NULL),0)::float8 held FROM payments`, range))[0];
  return { ...base, daily, netSales: daily.reduce((sum, d) => sum + d.net, 0), ...money };
}
