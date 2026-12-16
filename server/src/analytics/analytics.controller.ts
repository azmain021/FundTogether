import { Body, Controller, Get, Header, HttpCode, HttpStatus, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { CurrentUser } from '../auth/current-user.decorator';
import type { CurrentAccount } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.guard';
import { SessionGuard } from '../auth/session.guard';
import { SessionOriginGuard } from '../auth/session-origin.guard';
import { UserRole } from '../common/enums';
import { AnalyticsHistoryDto, AnalyticsRangeDto } from './analytics-range';
import { AnalyticsService } from './analytics.service';

@Controller('analytics')
@UseGuards(SessionGuard)
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('businesses/:id/metrics')
  @Roles(UserRole.BusinessOwner)
  @Header('Cache-Control', 'no-store')
  metrics(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @CurrentUser() user: CurrentAccount, @Query() query: AnalyticsRangeDto) {
    return this.analytics.readMetrics(id, user, query);
  }

  @Get('businesses/:id/reports')
  @Roles(UserRole.BusinessOwner)
  @Header('Cache-Control', 'no-store')
  history(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @CurrentUser() user: CurrentAccount, @Query() query: AnalyticsHistoryDto) {
    return this.analytics.history(id, user, query.before);
  }

  @Get('reports/:id')
  @Roles(UserRole.BusinessOwner)
  @Header('Cache-Control', 'no-store')
  report(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @CurrentUser() user: CurrentAccount) {
    return this.analytics.detail(id, user);
  }

  @Post('businesses/:id/reports')
  @Roles(UserRole.BusinessOwner)
  @UseGuards(SessionOriginGuard)
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  generate(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @CurrentUser() user: CurrentAccount, @Body() range: AnalyticsRangeDto) {
    return this.analytics.generate(id, user, range);
  }
}
