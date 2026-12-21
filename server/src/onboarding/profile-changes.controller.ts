import { Body, Controller, Get, Header, HttpCode, Param, Patch, Post, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { FileInterceptor } from '@nestjs/platform-express';
import { Types } from 'mongoose';
import { CurrentUser } from '../auth/current-user.decorator';
import type { CurrentAccount } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.guard';
import { SessionGuard } from '../auth/session.guard';
import { SessionOriginGuard } from '../auth/session-origin.guard';
import { UserRole } from '../common/enums';
import { MAX_DOCUMENT_BYTES } from './document-types';
import type { UploadedDocument } from './document-types';
import { DecideApplicationDto } from './dto/decide-application.dto';
import { RequestProfileChangeDto } from './dto/request-profile-change.dto';
import { ProfileChangesService } from './profile-changes.service';

// Profile
@Controller()
@UseGuards(SessionGuard)
export class ProfileChangesController {
  constructor(private readonly changes: ProfileChangesService) {}

  @Get('businesses/:id/profile-change')
  @Header('Cache-Control', 'no-store')
  @Roles(UserRole.BusinessOwner)
  latest(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @CurrentUser() owner: CurrentAccount) {
    return this.changes.latest(id, owner);
  }

  @Post('businesses/:id/profile-change')
  @Roles(UserRole.BusinessOwner)
  @UseGuards(SessionOriginGuard)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_DOCUMENT_BYTES, files: 1, fields: 5, parts: 7 } }))
  request(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @Body() dto: RequestProfileChangeDto, @UploadedFile() file: UploadedDocument | undefined, @CurrentUser() owner: CurrentAccount) {
    return this.changes.request(id, dto, file, owner);
  }

  @Get('admin/profile-changes')
  @Header('Cache-Control', 'no-store')
  @Roles(UserRole.Admin)
  queue() {
    return this.changes.queue();
  }

  @Get('admin/profile-changes/:id/:changeId/document')
  @Header('Cache-Control', 'no-store')
  @Roles(UserRole.Admin)
  @Header('X-Content-Type-Options', 'nosniff')
  async download(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @Param('changeId', ParseObjectIdPipe) changeId: Types.ObjectId) {
    const document = await this.changes.download(id, changeId);
    return new StreamableFile(document.stream, {
      type: document.mimeType,
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(document.originalName)}`,
    });
  }

  // Approval
  @Patch('admin/profile-changes/:id/:changeId')
  @Roles(UserRole.Admin)
  @UseGuards(SessionOriginGuard)
  @HttpCode(204)
  decide(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @Param('changeId', ParseObjectIdPipe) changeId: Types.ObjectId, @Body() dto: DecideApplicationDto, @CurrentUser() admin: CurrentAccount) {
    return this.changes.decide(id, changeId, dto, admin);
  }
}
