import { Global, Module } from '@nestjs/common';
import { QrSessionsController } from './qr-sessions.controller.js';
import { QrSessionsService } from './qr-sessions.service.js';

@Global()
@Module({
  controllers: [QrSessionsController],
  providers: [QrSessionsService],
  exports: [QrSessionsService],
})
export class QrSessionsModule {}
