import 'reflect-metadata';
import { BadRequestException, Body, Controller, HttpCode, NotFoundException, Param, Post, Put, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { authorize, type Permission } from '../../common/permissions/permissions.js';
import { currentUser } from '../auth/session.js';
import { addPayment, remit } from './service.js';

const id = z.string().uuid(), text = z.string().trim().max(300);
function parse<T extends z.ZodTypeAny>(schema: T, value: unknown): z.infer<T> {
  const r = schema.safeParse(value);
  if (!r.success) throw new BadRequestException(r.error.issues.map((i) => `${i.path}: ${i.message}`));
  return r.data;
}

@Controller('api/v1/orders/:id')
export class PaymentsController {
  @Post('payments') @HttpCode(204)
  async pay(@Req() req: Request, @Param('id') orderId: string, @Body() body: unknown) {
    const user = await currentUser(req);
    const data = parse(z.object({ amountMinor: z.number().int().min(-1e12).max(1e12).refine((n) => n !== 0), key: id,
      method: z.enum(['CASH_ON_DELIVERY', 'CASH', 'BANK_TRANSFER', 'OTHER']), heldByCourier: z.boolean().default(false) }), body);
    const permission: Permission = data.amountMinor < 0 ? 'payments.manage' : 'orders.write';
    await authorize(user.id, req.headers['x-business-id'], permission, (db, b) => addPayment(db, b, user.id, parse(id, orderId), data));
  }
  @Post('remit') @HttpCode(204)
  async received(@Req() req: Request, @Param('id') orderId: string) {
    const user = await currentUser(req);
    await authorize(user.id, req.headers['x-business-id'], 'payments.manage', (db) => remit(db, parse(id, orderId)));
  }
   @Put('delivery') @HttpCode(204)
  async delivery(@Req() req: Request, @Param('id') orderId: string, @Body() body: unknown) {
    const user = await currentUser(req);
    const idValue = parse(id, orderId);
    const d = parse(z.object({
      address: text.min(3),
      phone: text.min(6),
      provider: text.default(''),
      tracking: text.default(''),
      notes: text.default(''),
    }), body);

    await authorize(user.id, req.headers['x-business-id'], 'orders.write', async (db, businessId) => {
      if (!(await db.query(
        'SELECT 1 FROM orders WHERE id=$1 FOR UPDATE',
        [idValue],
      )).rowCount) {
        throw new NotFoundException();
      }

      await db.query(
        `INSERT INTO deliveries
          (business_id,order_id,address,phone,provider,tracking,notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (business_id,order_id)
         DO UPDATE SET
           address=$3,
           phone=$4,
           provider=$5,
           tracking=$6,
           notes=$7`,
        [businessId, idValue, d.address, d.phone, d.provider, d.tracking, d.notes],
      );
    });
  }
}