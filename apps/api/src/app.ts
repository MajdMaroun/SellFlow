import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import { AppController } from './modules/auth/controller.js';
import { ProductsController } from './modules/products/controller.js';
import { CustomersController } from './modules/customers/controller.js';
import { OrdersController } from './modules/orders/controller.js';
import { PaymentsController } from './modules/payments/controller.js';
import { InvoicesController } from './modules/invoices/controller.js';
import { DashboardController } from './modules/dashboard/controller.js';
import { HealthController } from './modules/health/controller.js';

@Module({ controllers: [AppController, ProductsController, CustomersController, OrdersController, PaymentsController, InvoicesController, DashboardController, HealthController] })
class AppModule {}

export async function createApp() {
  const origin = process.env.APP_ORIGIN;
  if (!origin) throw new Error('APP_ORIGIN is required');
  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
  app.getHttpAdapter().getInstance().set('trust proxy', process.env.TRUST_PROXY ?? 'loopback');
  app.enableShutdownHooks();
  // CSRF: state-changing requests must come from our own site.
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers.origin !== origin) res.status(403).json({ message: 'Bad origin' });
    else next();
  });
  return app;
}
