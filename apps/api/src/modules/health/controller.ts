import { Controller, Get } from '@nestjs/common';

@Controller()
export class HealthController {
  @Get('healthy')
  check() {
    return {
      status: 'ok',
      service: 'sellflow-api',
      timestamp: new Date().toISOString(),
    };
  }
}