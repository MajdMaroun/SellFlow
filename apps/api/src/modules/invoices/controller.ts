import 'reflect-metadata';
import { Controller, Get, NotFoundException, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { authorize } from '../../common/permissions/permissions.js';
import { withTenant } from '../../common/tenant/with-tenant.js';
import { currentUser, pool, rateLimit } from '../auth/session.js';
import { readInvoice, shareInvoice } from './service.js';

const uuid = (value: string) => {
  const r = z.string().uuid().safeParse(value);
  if (!r.success) throw new NotFoundException();
  return r.data;
};

@Controller('api/v1')
export class InvoicesController {
  @Post('orders/:id/invoice')
  async share(@Req() req: Request, @Param('id') id: string) {
    const user = await currentUser(req);
    return authorize(user.id, req.headers['x-business-id'], 'orders.write', (db, b) => shareInvoice(db, b, uuid(id)));
  }
  @Get('public/invoices/:token')
  async view(@Param('token') token: string) {
    // Keyed on the link, because the web server is the caller here, not the visitor.
    await rateLimit(`invoice:${token.slice(0, 80)}`, 120);
    return withTenant(pool, uuid(token.split('.')[0]!), (db) => readInvoice(db, token));
  }
}
