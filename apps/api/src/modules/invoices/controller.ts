import 'reflect-metadata';
import {
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Req,
} from '@nestjs/common';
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

    return authorize(
      user.id,
      req.headers['x-business-id'],
      'orders.write',
      (db, businessId) => shareInvoice(db, businessId, uuid(id)),
    );
  }

  @Get('public/invoices/:token')
  async view(@Req() req: Request, @Param('token') token: string) {
    // Rate-limit by visitor IP, not by the supplied token.
    const visitorIp =
      req.ip ?? req.socket.remoteAddress ?? 'unknown';

    await rateLimit(`public-invoice:${visitorIp}`, 120);

    // Expected format: business UUID + 32-byte Base64URL secret.
    if (token.length !== 80) {
      throw new NotFoundException();
    }

    const separator = token.indexOf('.');
    if (separator !== 36) {
      throw new NotFoundException();
    }

    const businessId = uuid(token.slice(0, separator));
    const secret = token.slice(separator + 1);

    if (!/^[A-Za-z0-9_-]{43}$/.test(secret)) {
      throw new NotFoundException();
    }

    return withTenant(
      pool,
      businessId,
      (db) => readInvoice(db, token),
    );
  }
}