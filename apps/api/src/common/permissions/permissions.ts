import { ForbiddenException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { pool } from '../../modules/auth/session.js';
import { withTenant } from '../tenant/with-tenant.js';

const all = ['business.read', 'business.update', 'products.read', 'products.write', 'inventory.adjust', 'customers.read', 'customers.write', 'customers.export', 'orders.read', 'orders.write', 'payments.manage'] as const;
export type Permission = (typeof all)[number];
const grants: Record<string, readonly Permission[]> = {
  OWNER: all, ADMIN: all, MANAGER: ['payments.manage', 'business.read', 'products.read', 'products.write', 'inventory.adjust', 'customers.read', 'customers.write', 'orders.read', 'orders.write'],
  EMPLOYEE: ['business.read', 'products.read', 'customers.read', 'customers.write', 'orders.read', 'orders.write'],
};

/** Checks membership and permission, then runs fn inside that business only. */
export async function authorize<T>(userId: string, header: unknown, permission: Permission,
  fn: (db: PoolClient, businessId: string) => Promise<T>): Promise<T> {
  const id = z.string().uuid().safeParse(header);
  if (!id.success) throw new ForbiddenException();
  return withTenant(pool, id.data, async (db) => {
    const { rows } = await db.query('SELECT role FROM memberships WHERE business_id=$1 AND user_id=$2', [id.data, userId]);
    if (!grants[rows[0]?.role]?.includes(permission)) throw new ForbiddenException();
    return fn(db, id.data);
  });
}
