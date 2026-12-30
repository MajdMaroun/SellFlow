import 'reflect-metadata';
import { BadRequestException, Body, ConflictException, Controller, Get, Header, NotFoundException, Param, Patch, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { authorize } from '../../common/permissions/permissions.js';
import { currentUser } from '../auth/session.js';
import { csvCell, normalizePhone } from './format.js';

const optional = z.string().trim().max(500).default('');
const Customer = z.object({ fullName: z.string().trim().min(2).max(120),
  phone: z.string().max(30).transform(normalizePhone).refine((p) => /^\+?\d{6,15}$/.test(p), 'Invalid phone'),
  email: z.union([z.literal(''), z.string().trim().email()]).default(''), address: optional, city: optional, notes: optional });
function parse<T extends z.ZodTypeAny>(schema: T, value: unknown): z.infer<T> {
  const r = schema.safeParse(value);
  if (!r.success) throw new BadRequestException(r.error.issues.map((i) => `${i.path}: ${i.message}`));
  return r.data;
}
const columns = 'id, full_name AS "fullName", phone, email, address, city, notes';
const values = (c: z.infer<typeof Customer>) => [c.fullName, c.phone, c.email, c.address, c.city, c.notes];
const duplicate = (e: any): never => { if (e.code === '23505') throw new ConflictException('Phone already saved'); throw e; };
const run = async <T>(req: Request, permission: Parameters<typeof authorize>[2], fn: Parameters<typeof authorize<T>>[3]) =>
  authorize((await currentUser(req)).id, req.headers['x-business-id'], permission, fn);

@Controller('api/v1/customers')
export class CustomersController {
  @Get()
  list(@Req() req: Request, @Query() query: unknown) {
    const q = parse(z.object({ page: z.coerce.number().int().min(1).max(10000).default(1), search: z.string().max(80).default('') }), query);
    return run(req, 'customers.read', async (db) => (await db.query(
      `SELECT ${columns} FROM customers WHERE $1 = '' OR strpos(lower(full_name), lower($1)) > 0 OR strpos(phone, $1) > 0
       ORDER BY created_at DESC, id LIMIT 25 OFFSET $2`, [q.search.trim(), (q.page - 1) * 25])).rows);
  }
  @Get('export') @Header('content-type', 'text/csv; charset=utf-8') @Header('content-disposition', 'attachment; filename="customers.csv"')
  export(@Req() req: Request, @Query('business') business: string) {
    // A download link cannot send headers, so the business comes from the query and is checked the same way.
    req.headers['x-business-id'] = business;
    return run(req, 'customers.export', async (db) => {
      const { rows } = await db.query('SELECT full_name, phone, email, address, city, notes FROM customers ORDER BY full_name');
      return '\uFEFF' + [['Name', 'Phone', 'Email', 'Address', 'City', 'Notes'], ...rows.map(Object.values)]
        .map((r) => r.map(csvCell).join(',')).join('\r\n');
    });
  }
  @Post()
  create(@Req() req: Request, @Body() body: unknown) {
    const c = parse(Customer, body);
    return run(req, 'customers.write', async (db, businessId) => (await db.query(
      `INSERT INTO customers (business_id,full_name,phone,email,address,city,notes) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING ${columns}`,
      [businessId, ...values(c)])).rows[0]).catch(duplicate);
  }
  @Patch(':id')
  update(@Req() req: Request, @Param('id') id: string, @Body() body: unknown) {
    const c = parse(Customer, body), key = parse(z.string().uuid(), id);
    return run(req, 'customers.write', async (db) => {
      const { rows } = await db.query(`UPDATE customers SET full_name=$2,phone=$3,email=$4,address=$5,city=$6,notes=$7
        WHERE id=$1 RETURNING ${columns}`, [key, ...values(c)]);
      if (!rows[0]) throw new NotFoundException();
      return rows[0];
    }).catch(duplicate);
  }
}
