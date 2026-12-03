import { Module } from '@nestjs/common';
import { PortalsController } from './portals.controller.js';

@Module({
  controllers: [PortalsController],
})
export class PortalsModule {}
