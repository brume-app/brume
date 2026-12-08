import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ExportsService } from './exports.service.js';

/**
 * Serves the `/projects/:id/export` endpoints.
 */
@Controller('projects/:id/export')
export class ExportsController {
  constructor(private readonly exports: ExportsService) {}

  /**
   * What an export of the saved project would change on the existing rows,
   * for the builder to show before the export (#196).
   */
  @Get('changes')
  changes(@Param('id', ParseUUIDPipe) id: string) {
    return this.exports.changes(id);
  }
}
