import { Controller, Get, Header, Query, UseGuards } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { Types } from 'mongoose';
import { CurrentUser } from '../auth/current-user.decorator';
import type { CurrentAccount } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.guard';
import { SessionGuard } from '../auth/session.guard';
import { UserRole } from '../common/enums';
import { FinancialOverviewService } from './financial-overview.service';

class FinancialQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(10000)
  page = 1;
  @IsOptional() @IsIn(['scheduled', 'due', 'overdue', 'defaulted', 'processing', 'paid'])
  status?: string;
}
@Controller('financial')
@UseGuards(SessionGuard)
// Financials
export class FinancialOverviewController {
  constructor(private readonly financial: FinancialOverviewService) {}
  @Get('overview')
  @Roles(UserRole.Investor, UserRole.BusinessOwner, UserRole.Admin)
  @Header('Cache-Control', 'no-store')
  overview(@CurrentUser() user: CurrentAccount, @Query() query: FinancialQuery) {
    return this.financial.overview({ id: new Types.ObjectId(user.id), role: user.role }, query.page, query.status);
  }
  @Get('ledger')
  @Roles(UserRole.Admin)
  @Header('Cache-Control', 'no-store')
  ledger(@Query() query: FinancialQuery) { return this.financial.ledger(query.page); }
}
