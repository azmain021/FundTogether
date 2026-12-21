import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator';
import type { CurrentAccount } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.guard';
import { SessionGuard } from '../auth/session.guard';
import { SessionOriginGuard } from '../auth/session-origin.guard';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { CampaignFinancialModel, UserRole } from '../common/enums';
import { CampaignsService } from './campaigns.service';
import { CampaignReviewService } from './campaign-review.service';
import { CampaignLifecycleService } from './campaign-lifecycle.service';
import { CreateCampaignDto } from './dto/create-campaign.dto';
import { UpdateCampaignDto } from './dto/update-campaign.dto';
import { ListCampaignsDto } from './dto/list-campaigns.dto';
import { CancelCampaignDto } from './dto/cancel-campaign.dto';
import { RepaymentPreviewDto } from '../repayments/dto/repayment-agreement.dto';

@Controller('campaigns')
@UseGuards(SessionGuard)
export class CampaignsController {
  constructor(
    private readonly campaignsService: CampaignsService,
    private readonly reviews: CampaignReviewService,
    private readonly lifecycle: CampaignLifecycleService,
  ) {}

  @Post()
  @Roles(UserRole.BusinessOwner)
  @UseGuards(SessionOriginGuard)
  create(@Body() dto: CreateCampaignDto, @CurrentUser() user: CurrentAccount) {
    return this.campaignsService.create(dto, user);
  }

  // Repayment
  @Post('repayment-preview')
  @HttpCode(200)
  @Roles(UserRole.BusinessOwner, UserRole.Investor, UserRole.Admin)
  @UseGuards(SessionOriginGuard)
  @Header('Cache-Control', 'no-store')
  previewRepayment(@Body() dto: RepaymentPreviewDto) {
    return CampaignsService.repaymentPreview(dto.principal, dto.agreement);
  }

  @Get(['mine', ''])
  @Roles(UserRole.BusinessOwner)
  findMine(@Query() query: ListCampaignsDto, @CurrentUser() user: CurrentAccount) {
    return this.campaignsService.findMine(user.id, query);
  }

  @Get(':id')
  @Roles(UserRole.BusinessOwner, UserRole.Admin)
  findOne(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @CurrentUser() user: CurrentAccount) {
    return this.reviews.detail(id, user);
  }

  @Post(':id/close')
  @HttpCode(200)
  @Roles(UserRole.BusinessOwner, UserRole.Admin)
  @UseGuards(SessionOriginGuard)
  async close(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @CurrentUser() user: CurrentAccount) {
    await this.campaignsService.findForUser(id, user);
    return this.lifecycle.close(id, { id: new Types.ObjectId(user.id), role: user.role });
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @Roles(UserRole.Admin)
  @UseGuards(SessionOriginGuard)
  cancel(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @Body() dto: CancelCampaignDto, @CurrentUser() user: CurrentAccount) {
    return this.lifecycle.cancel(id, { id: new Types.ObjectId(user.id), role: user.role }, dto.reason);
  }

  // Settlement
  @Get(':id/settlement')
  @Roles(UserRole.BusinessOwner, UserRole.Admin)
  @Header('Cache-Control', 'no-store')
  async settlement(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @CurrentUser() user: CurrentAccount) {
    const campaign = await this.campaignsService.findForUser(id, user);
    if (campaign.financialModel !== CampaignFinancialModel.Repayment) return { financialModel: CampaignFinancialModel.Legacy };
    const collected = (campaign.totalUnits - campaign.remainingUnits) * campaign.unitPrice;
    const settledAmount = campaign.settledAmount ?? 0;
    const refundedAmount = campaign.refundedAmount ?? 0;
    return { financialModel: campaign.financialModel, settlementStatus: campaign.settlementStatus,
      escrowAmount: collected - settledAmount - refundedAmount, settledAmount, refundedAmount,
      settledAt: campaign.settledAt, refundCompletedAt: campaign.refundCompletedAt, cancellationReason: campaign.cancellationReason };
  }

  @Get(':id/timeline')
  @Roles(UserRole.BusinessOwner, UserRole.Admin)
  @Header('Cache-Control', 'no-store')
  async timeline(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @CurrentUser() user: CurrentAccount) {
    await this.campaignsService.findForUser(id, user);
    return this.lifecycle.timeline(id);
  }

  @Get(':id/revisions')
  @Roles(UserRole.BusinessOwner, UserRole.Admin)
  @Header('Cache-Control', 'no-store')
  listRevisions(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @CurrentUser() user: CurrentAccount) {
    return this.reviews.listRevisions(id, user);
  }

  @Get(':id/revisions/:version')
  @Roles(UserRole.BusinessOwner, UserRole.Admin)
  @Header('Cache-Control', 'no-store')
  revision(
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Param('version', ParseIntPipe) version: number,
    @CurrentUser() user: CurrentAccount,
  ) {
    return this.reviews.revision(id, version, user);
  }

  @Post(':id/submit')
  @HttpCode(200)
  @Roles(UserRole.BusinessOwner)
  @UseGuards(SessionOriginGuard)
  submit(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @CurrentUser() user: CurrentAccount) {
    return this.reviews.submit(id, user);
  }

  @Patch(':id')
  @Roles(UserRole.BusinessOwner)
  @UseGuards(SessionOriginGuard)
  update(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @Body() dto: UpdateCampaignDto, @CurrentUser() user: CurrentAccount) {
    return this.campaignsService.update(id, dto, user);
  }

  @Delete(':id')
  @Roles(UserRole.BusinessOwner)
  @UseGuards(SessionOriginGuard)
  @HttpCode(204)
  remove(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @CurrentUser() user: CurrentAccount) {
    return this.campaignsService.remove(id, user);
  }
}
