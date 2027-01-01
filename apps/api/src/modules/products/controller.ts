import 'reflect-metadata';
import { BadRequestException, Body, ConflictException, Controller, Get, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { authorize } from '../../common/permissions/permissions.js';
import { currentUser } from '../auth/session.js';
import { adjustStock } from './stock.js';

const money = z.number().int().min(0).max(1e13);
const NewProduct = z.object({
  name: z.string().trim().min(1).max(120), description: z.string().max(2000).optional(),
  variants: z.array(z.object({ sku: z.string().trim().min(1).max(60), label: z.string().max(60).default(''),
    priceMinor: money, costMinor: money.optional(), lowStockAt: z.number().int().min(0).max(1e6).default(0) })).min(1).max(50),
});
const Adjustment = z.object({
  variantId: z.string().uuid(),
  change: z.number().int().min(-1e6).max(1e6).refine((n) => n !== 0),
  reason: z.string().trim().min(2).max(200), key: z.string().uuid() });
function parse<T extends z.ZodTypeAny>(schema: T, value: unknown): z.infer<T> {
  const r = schema.safeParse(value);
  if (!r.success) throw new BadRequestException(r.error.issues.map((i) => `${i.path}: ${i.message}`));
  return r.data;
}

@Controller('api/v1')
export class ProductsController {
  @Get('products')
  async list(@Req() req: Request, @Query() query: unknown) {
    const user = await currentUser(req);
    const q = parse(z.object({ page: z.coerce.number().int().min(1).max(10000).default(1), search: z.string().max(80).default('') }), query);
    return authorize(user.id, req.headers['x-business-id'], 'products.read', async (db) => (await db.query(
      `SELECT p.id, p.name, json_agg(json_build_object('id', v.id, 'sku', v.sku, 'label', v.label, 'priceMinor', v.price_minor,
         'onHand', v.on_hand, 'reserved', v.reserved, 'low', v.on_hand - v.reserved <= v.low_stock_at) ORDER BY v.sku) AS variants
       FROM products p JOIN variants v ON v.product_id = p.id
       WHERE p.archived_at IS NULL AND strpos(lower(p.name), lower($1)) > 0 OR ($1 = '' AND p.archived_at IS NULL)
       GROUP BY p.id ORDER BY p.created_at DESC, p.id LIMIT 25 OFFSET $2`, [q.search, (q.page - 1) * 25])).rows);
  }
  @Post('products')
  async create(@Req() req: Request, @Body() body: unknown) {
    const user = await currentUser(req);
    const data = parse(NewProduct, body);
    return authorize(user.id, req.headers['x-business-id'], 'products.write', async (db, businessId) => {
      const id = (await db.query('INSERT INTO products (business_id,name,description) VALUES ($1,$2,$3) RETURNING id',
        [businessId, data.name, data.description])).rows[0].id;
      const variants = [];
      for (const v of data.variants) variants.push((await db.query(
        `INSERT INTO variants (business_id,product_id,sku,label,price_minor,cost_minor,low_stock_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, sku`,
        [businessId, id, v.sku, v.label, v.priceMinor, v.costMinor, v.lowStockAt])).rows[0]);
      return { id, variants };
    }).catch((e) => { if (e.code === '23505') throw new ConflictException('SKU already exists'); throw e; });
  }
  @Post('inventory/adjustments')
  async adjust(@Req() req: Request, @Body() body: unknown) {
    const user = await currentUser(req);
    const data = parse(Adjustment, body);
    return authorize(user.id, req.headers['x-business-id'], 'inventory.adjust',
      (db, businessId) => adjustStock(db, businessId, user.id, data));
  }
}
