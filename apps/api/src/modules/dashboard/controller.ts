import 'reflect-metadata';
import { BadRequestException, Controller, Get, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { authorize } from '../../common/permissions/permissions.js';
import { currentUser } from '../auth/session.js';
import { dashboard } from './service.js';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d)).optional();
const Query_ = z.object({ days: z.coerce.number().int().min(1).max(366).default(30), from: date, to: date })
  .refine((q) => !q.from || !q.to || q.from <= q.to);

@Controller('api/v1/dashboard')
export class DashboardController {
  @Get()
  async get(@Req() req: Request, @Query() query: unknown) {
    const user = await currentUser(req);
    const q = Query_.safeParse(query);
    if (!q.success) throw new BadRequestException('Invalid date range');
    return authorize(user.id, req.headers['x-business-id'], 'business.read', async (db, id) => {
      const { role } = (await db.query('SELECT role FROM memberships WHERE business_id=$1 AND user_id=$2', [id, user.id])).rows[0];
      return dashboard(db, q.data.from, q.data.to, q.data.days, role !== 'EMPLOYEE');
    });
  }
}
