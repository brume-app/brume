import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { ExportsService } from './exports.service.js';

/**
 * Feature module for the exports of projects and their migration history.
 */
@Module({
  imports: [PrismaModule],
  providers: [ExportsService],
  exports: [ExportsService],
})
export class ExportsModule {}
