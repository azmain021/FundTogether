import { Controller, Get, Header, Param, Query, UseGuards } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { Roles } from '../auth/roles.guard';
import { SessionGuard } from '../auth/session.guard';
import { UserRole } from '../common/enums';
import { AuditReader } from './audit-reader.service';
import { AuditPageDto, AuditQueryDto } from './dto/audit-query.dto';

@Controller('admin/audit-events')
@UseGuards(SessionGuard)
export class AuditController {
  constructor(private readonly audit: AuditReader) {}

  @Get()
  @Roles(UserRole.Admin)
  @Header('Cache-Control', 'no-store')
  list(@Query() query: AuditQueryDto) {
    return this.audit.list(query);
  }

  @Get('entity/:type/:id')
  @Roles(UserRole.Admin)
  @Header('Cache-Control', 'no-store')
  timeline(@Param('type') type: string, @Param('id', ParseObjectIdPipe) id: Types.ObjectId, @Query() query: AuditPageDto) {
    return this.audit.timeline(type, id, query.page);
  }
}
