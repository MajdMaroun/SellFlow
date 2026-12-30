import 'reflect-metadata';
import { BadRequestException, Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { authorize } from '../../common/permissions/permissions.js';
import { currentUser } from '../auth/session.js';
import { createOrder, next, transition } from './service.js';

const id = z.string().uuid(), money = z.number().int().min(0).max(1e12);
const Order = z.object({ customerId: id, key: id, discountMinor: money.default(0), deliveryMinor: money.default(0),
  notes: z.string().max(1000).default(''), items: z.array(z.object({ variantId: id, quantity: z.number().int().min(1).max(10000) })).min(1).max(100) });
function parse<T extends z.ZodTypeAny>(schema: T, value: unknown): z.infer<T> {
  const r = schema.safeParse(value);
  if (!r.success) throw new BadRequestException(r.error.issues.map((i) => `${i.path}: ${i.message}`));
  return r.data;
}

@Controller('api/v1/orders')
export class OrdersController {
  @Get()
  async list(@Req() req: Request, @Query() query: unknown) {
    const user = await currentUser(req);
    const q = parse(z.object({ page: z.coerce.number().int().min(1).max(10000).default(1), status: z.enum(Object.keys(next) as [string, ...string[]]).optional() }), query);
    return authorize(user.id, req.headers['x-business-id'], 'orders.read', async (db) => (await db.query(
      `SELECT o.id, o.number, o.status, o.currency, o.total_minor AS "totalMinor", o.created_at AS "createdAt", c.full_name AS customer,
       (SELECT json_agg(json_build_object('name', i.name, 'quantity', i.quantity)) FROM order_items i WHERE i.order_id = o.id) AS items
       , (SELECT coalesce(sum(amount_minor),0)::float8 FROM payments p WHERE p.order_id = o.id) AS paid
       , (SELECT coalesce(sum(amount_minor),0)::float8 FROM payments p WHERE p.order_id = o.id AND held_by_courier AND remitted_at IS NULL) AS held
       , (SELECT row_to_json(d) FROM deliveries d WHERE d.order_id = o.id) AS delivery
       FROM orders o JOIN customers c ON c.id = o.customer_id WHERE $1::text IS NULL OR o.status = $1
       ORDER BY o.number DESC LIMIT 25 OFFSET $2`, [q.status ?? null, (q.page - 1) * 25])).rows);
  }
  @Post()
  async create(@Req() req: Request, @Body() body: unknown) {
    const user = await currentUser(req);
    const data = parse(Order, body);
    return authorize(user.id, req.headers['x-business-id'], 'orders.write', (db, businessId) => createOrder(db, businessId, user.id, data));
  }
  @Post(':id/transition')
  async move(@Req() req: Request, @Param('id') orderId: string, @Body() body: unknown) {
    const user = await currentUser(req);
    const data = parse(z.object({ to: z.string().refine((s) => Object.hasOwn(next, s)), restock: z.boolean().default(false) }), body);
    return authorize(user.id, req.headers['x-business-id'], 'orders.write',
      (db, businessId) => transition(db, businessId, user.id, parse(id, orderId), data.to, data.restock));
  }
}
