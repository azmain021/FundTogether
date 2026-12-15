import { Body, Controller, Delete, Get, Header, HttpCode, Param, Patch, Post, Query, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { FileInterceptor } from '@nestjs/platform-express';
import { Types } from 'mongoose';
import { Roles } from '../auth/roles.guard';
import { UserRole } from '../common/enums';
import { SessionGuard } from '../auth/session.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import type { CurrentAccount } from '../auth/current-user.decorator';
import { SessionOriginGuard } from '../auth/session-origin.guard';
import { MAX_DOCUMENT_BYTES } from './document-types';
import type { UploadedDocument } from './document-types';
import { UploadDocumentDto } from './dto/upload-document.dto';
import { ReviewDocumentDto } from './dto/review-document.dto';
import { DecideApplicationDto } from './dto/decide-application.dto';
import { ApplicationQueueDto } from './dto/application-queue.dto';
import { OnboardingService } from './onboarding.service';

// # Onboarding routes
@Controller()
@UseGuards(SessionGuard)
export class OnboardingController {
  constructor(private readonly onboarding: OnboardingService) {}

  @Post('businesses/:id/documents')
  @Roles(UserRole.BusinessOwner)
  @UseGuards(SessionOriginGuard)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_DOCUMENT_BYTES, files: 1, fields: 2, parts: 3 } }))
  upload(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @Body() dto: UploadDocumentDto, @UploadedFile() file: UploadedDocument, @CurrentUser() user: CurrentAccount) {
    return this.onboarding.upload(id, dto, file, user);
  }

  @Get('businesses/:id/documents')
  @Header('Cache-Control', 'no-store')
  list(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @CurrentUser() user: CurrentAccount) {
    return this.onboarding.list(id, user);
  }

  @Get('documents/:id/download')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async download(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @CurrentUser() user: CurrentAccount) {
    const document = await this.onboarding.download(id, user);
    return new StreamableFile(document.stream, {
      type: document.mimeType,
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(document.originalName)}`,
    });
  }

  @Get('admin/documents/:id/preview')
  @Roles(UserRole.Admin)
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async preview(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @CurrentUser() user: CurrentAccount) {
    const document = await this.onboarding.download(id, user);
    return new StreamableFile(document.stream, {
      type: document.mimeType,
      disposition: 'inline',
    });
  }

  @Delete('documents/:id')
  @Roles(UserRole.BusinessOwner)
  @UseGuards(SessionOriginGuard)
  @HttpCode(204)
  remove(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @CurrentUser() user: CurrentAccount) {
    return this.onboarding.remove(id, user);
  }

  @Get('businesses/:id/eligibility')
  @Roles(UserRole.BusinessOwner)
  eligibility(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @CurrentUser() user: CurrentAccount) {
    return this.onboarding.eligibility(id, user);
  }

  @Post('businesses/:id/applications')
  @Roles(UserRole.BusinessOwner)
  @UseGuards(SessionOriginGuard)
  submit(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @CurrentUser() user: CurrentAccount) {
    return this.onboarding.submit(id, user);
  }

  @Get('businesses/:id/applications/current')
  @Header('Cache-Control', 'no-store')
  current(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @CurrentUser() user: CurrentAccount) {
    return this.onboarding.current(id, user);
  }

  @Get('businesses/:id/applications')
  history(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @CurrentUser() user: CurrentAccount) {
    return this.onboarding.history(id, user);
  }

  @Get('admin/applications')
  @Roles(UserRole.Admin)
  adminQueue(@Query() query: ApplicationQueueDto) {
    return this.onboarding.adminQueue(query);
  }

  @Get('admin/applications/:id')
  @Roles(UserRole.Admin)
  adminDetail(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @CurrentUser() user: CurrentAccount) {
    return this.onboarding.adminDetail(id, user);
  }

  @Post('admin/documents/:id/reviews')
  @Roles(UserRole.Admin)
  @UseGuards(SessionOriginGuard)
  reviewDocument(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @Body() dto: ReviewDocumentDto, @CurrentUser() user: CurrentAccount) {
    return this.onboarding.reviewDocument(id, dto, user);
  }

  @Post('admin/applications/:id/request-changes')
  @Roles(UserRole.Admin)
  @UseGuards(SessionOriginGuard)
  requestChanges(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @CurrentUser() user: CurrentAccount) {
    return this.onboarding.requestChanges(id, user);
  }

  @Patch('admin/applications/:id/decision')
  @Roles(UserRole.Admin)
  @UseGuards(SessionOriginGuard)
  decide(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @Body() dto: DecideApplicationDto, @CurrentUser() user: CurrentAccount) {
    return this.onboarding.decide(id, dto, user);
  }
}
