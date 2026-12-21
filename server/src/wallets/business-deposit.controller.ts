import { Body, Controller, Get, Header, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { IsEnum, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import { Type } from 'class-transformer';
import { Types } from 'mongoose';
import { CurrentUser } from '../auth/current-user.decorator';
import type { CurrentAccount } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.guard';
import { SessionGuard } from '../auth/session.guard';
import { SessionOriginGuard } from '../auth/session-origin.guard';
import { UserRole } from '../common/enums';
import { BusinessDepositService } from './business-deposit.service';
import { BusinessFundsSource, DepositStatus } from './schemas/business-deposit.schema';

class RequestDepositDto {
  @IsInt() @Min(1) @Max(Number.MAX_SAFE_INTEGER)
  amount: number;
  @IsString() @MinLength(1) @MaxLength(1000)
  reason: string;
  @IsUUID()
  idempotencyKey: string;
}
class DecideDepositDto {
  @IsIn([DepositStatus.Approved, DepositStatus.Rejected])
  decision: DepositStatus.Approved | DepositStatus.Rejected;
  @IsString() @MinLength(1) @MaxLength(1000)
  reason: string;
}
class DepositQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(10000)
  page = 1;
  @IsOptional() @IsEnum(DepositStatus)
  status?: DepositStatus;
}

@Controller()
@UseGuards(SessionGuard)
export class BusinessDepositController {
  constructor(private readonly deposits: BusinessDepositService) {}
  private actor(user: CurrentAccount) { return { id: new Types.ObjectId(user.id), role: user.role }; }

  // Deposits
  @Get('business/deposits')
  @Roles(UserRole.BusinessOwner)
  @Header('Cache-Control', 'no-store')
  listOwner(@CurrentUser() user: CurrentAccount, @Query() query: DepositQuery) {
    return this.deposits.list(this.actor(user), query.page, query.status);
  }
  @Post('business/deposits')
  @Roles(UserRole.BusinessOwner)
  @UseGuards(SessionOriginGuard)
  request(@CurrentUser() user: CurrentAccount, @Body() dto: RequestDepositDto) {
    return this.deposits.request(this.actor(user), dto.amount, dto.reason, dto.idempotencyKey);
  }
  // Withdrawals
  @Get(['business/withdrawals', 'business/wallet/withdrawals'])
  @Roles(UserRole.BusinessOwner)
  @Header('Cache-Control', 'no-store')
  listWithdrawals(@CurrentUser() user: CurrentAccount, @Query() query: DepositQuery) {
    return this.deposits.list(this.actor(user), query.page, query.status, BusinessFundsSource.Withdrawal);
  }

  @Post(['business/withdrawals', 'business/wallet/withdrawals'])
  @Roles(UserRole.BusinessOwner)
  @UseGuards(SessionOriginGuard)
  requestWithdrawal(@CurrentUser() user: CurrentAccount, @Body() dto: RequestDepositDto) {
    return this.deposits.request(this.actor(user), dto.amount, dto.reason, dto.idempotencyKey, BusinessFundsSource.Withdrawal);
  }

  @Get('admin/withdrawals')
  @Roles(UserRole.Admin)
  @Header('Cache-Control', 'no-store')
  listAdminWithdrawals(@CurrentUser() user: CurrentAccount, @Query() query: DepositQuery) {
    return this.deposits.list(this.actor(user), query.page, query.status, BusinessFundsSource.Withdrawal);
  }

  // Approval
  @Post('admin/withdrawals/:id/decision')
  @Roles(UserRole.Admin)
  @UseGuards(SessionOriginGuard)
  decideWithdrawal(@CurrentUser() user: CurrentAccount, @Param('id', ParseObjectIdPipe) id: Types.ObjectId, @Body() dto: DecideDepositDto) {
    return this.deposits.decide(this.actor(user), id, dto.decision, dto.reason, BusinessFundsSource.Withdrawal);
  }

  @Get('admin/deposits')
  @Roles(UserRole.Admin)
  @Header('Cache-Control', 'no-store')
  listAdmin(@CurrentUser() user: CurrentAccount, @Query() query: DepositQuery) {
    return this.deposits.list(this.actor(user), query.page, query.status);
  }
  // Approval
  @Post('admin/deposits/:id/decision')
  @Roles(UserRole.Admin)
  @UseGuards(SessionOriginGuard)
  decide(@CurrentUser() user: CurrentAccount, @Param('id', ParseObjectIdPipe) id: Types.ObjectId, @Body() dto: DecideDepositDto) {
    return this.deposits.decide(this.actor(user), id, dto.decision, dto.reason);
  }
}
