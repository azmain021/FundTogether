import { Body, Controller, Get, Header, NotFoundException, Param, Post, Query, UseGuards } from '@nestjs/common';
import { InjectModel, ParseObjectIdPipe } from '@nestjs/mongoose';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { Model, Types } from 'mongoose';
import { CurrentUser } from '../auth/current-user.decorator';
import type { CurrentAccount } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.guard';
import { SessionGuard } from '../auth/session.guard';
import { SessionOriginGuard } from '../auth/session-origin.guard';
import { Campaign } from '../campaigns/schemas/campaign.schema';
import { UserRole } from '../common/enums';
import { RepaymentProcessingService } from './repayment-processing.service';
import { RepaymentPayment } from './schemas/repayment-payment.schema';

class DefaultRepaymentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason: string;
}

@Controller()
@UseGuards(SessionGuard)
// Repayment
export class RepaymentsController {
  constructor(
    @InjectModel(Campaign.name) private readonly campaigns: Model<Campaign>,
    @InjectModel(RepaymentPayment.name) private readonly payments: Model<RepaymentPayment>,
    private readonly processor: RepaymentProcessingService,
  ) {}

  @Get('business/repayments')
  @Header('Cache-Control', 'no-store')
  @Roles(UserRole.BusinessOwner)
  business(@CurrentUser() user: CurrentAccount, @Query('page') page?: string) {
    return this.list(new Types.ObjectId(user.id), page);
  }

  @Get('admin/repayments')
  @Header('Cache-Control', 'no-store')
  @Roles(UserRole.Admin)
  admin(@Query('page') page?: string) {
    return this.list(undefined, page);
  }

  @Get('campaigns/:id/repayments')
  @Roles(UserRole.BusinessOwner, UserRole.Admin)
  @Header('Cache-Control', 'no-store')
  async campaign(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @CurrentUser() user: CurrentAccount) {
    const ownerId = user.role === UserRole.BusinessOwner ? new Types.ObjectId(user.id) : undefined;
    if (!await this.campaigns.exists({ _id: id, ...(ownerId ? { ownerId } : {}) })) throw new NotFoundException('Campaign not found');
    return this.list(ownerId, undefined, id);
  }

  private async list(ownerId?: Types.ObjectId, page?: string, campaignId?: Types.ObjectId) {
    const offset = Math.min(10000, Math.max(0, (Number.parseInt(page ?? '1', 10) || 1) - 1)) * 50;
    return this.campaigns.aggregate([
      { $match: { 'repaymentSchedule.installments': { $exists: true }, ...(ownerId ? { ownerId } : {}), ...(campaignId ? { _id: campaignId } : {}) } },
      { $unwind: '$repaymentSchedule.installments' },
      { $sort: { 'repaymentSchedule.installments.dueDate': 1, _id: 1 } },
      { $skip: offset }, { $limit: 50 },
      { $lookup: { from: this.payments.collection.name, let: { campaign: '$_id', number: '$repaymentSchedule.installments.installmentNumber' },
        pipeline: [{ $match: { $expr: { $and: [{ $eq: ['$campaignId', '$$campaign'] }, { $eq: ['$installmentNumber', '$$number'] }] } } }], as: 'payment' } },
      { $project: { campaignId: '$_id', title: 1, installment: '$repaymentSchedule.installments', payment: { $first: '$payment' }, _id: 0 } },
    ]).exec();
  }

  @Post('admin/repayments/:id/retry')
  @Roles(UserRole.Admin)
  @UseGuards(SessionOriginGuard)
  retry(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @CurrentUser() user: CurrentAccount) {
    return this.processor.retry(id, { id: new Types.ObjectId(user.id), role: user.role });
  }

  @Post('admin/repayments/:id/default')
  @Roles(UserRole.Admin)
  @UseGuards(SessionOriginGuard)
  classify(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @CurrentUser() user: CurrentAccount, @Body() body: DefaultRepaymentDto) {
    return this.processor.classifyDefault(id, { id: new Types.ObjectId(user.id), role: user.role }, body.reason);
  }
}
