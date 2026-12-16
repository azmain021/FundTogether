import { BadRequestException, Body, Controller, Get, Header, Param, Post, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { Types } from 'mongoose';
import { CurrentUser } from '../auth/current-user.decorator';
import type { CurrentAccount } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.guard';
import { SessionOriginGuard } from '../auth/session-origin.guard';
import { SessionGuard } from '../auth/session.guard';
import { UserRole } from '../common/enums';
import { CreateInvestmentDto } from './dto/create-investment.dto';
import { ListInvestmentsDto } from './dto/list-investments.dto';
import { InvestmentsService } from './investments.service';

@Controller('investments')
@UseGuards(SessionGuard)
export class InvestmentsController {
  constructor(private readonly investments: InvestmentsService) {}

  @Post()
  @Roles(UserRole.Investor)
  @UseGuards(SessionOriginGuard)
  @Header('Cache-Control', 'no-store')
  async purchase(
    @CurrentUser() user: CurrentAccount,
    @Body() dto: CreateInvestmentDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { replayed, receipt } = await this.investments.purchase(new Types.ObjectId(user.id), dto);
    response.status(replayed ? 200 : 201);
    return receipt;
  }

  @Get('me')
  @Roles(UserRole.Investor)
  @Header('Cache-Control', 'no-store')
  listMine(@CurrentUser() user: CurrentAccount, @Query() query: ListInvestmentsDto) {
    return this.investments.listMine(new Types.ObjectId(user.id), query);
  }

  @Get('me/statement.csv')
  @Roles(UserRole.Investor)
  async statement(
    @CurrentUser() user: CurrentAccount,
    @Query() query: ListInvestmentsDto,
    @Res() response: Response,
  ) {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader('Content-Disposition', 'attachment; filename="fundtogether-investments.csv"');
    response.write('Receipt number,Date,Campaign,Units,Unit price,Total,Status\r\n');
    const cursor = this.investments.statementCursor(new Types.ObjectId(user.id), query);
    for await (const row of cursor) {
      const campaign = row.campaignId as unknown as { title?: string };
      const values = [
        row.receiptNumber,
        row.createdAt instanceof Date ? row.createdAt.toISOString() : new Date(row.createdAt).toISOString(),
        campaign?.title ?? 'Campaign no longer available',
        row.units,
        row.unitPriceAtPurchase,
        row.totalCost,
        row.status,
      ];
      const csv = values.map(value => `"${String(value).replaceAll('"', '""')}"`).join(',');
      if (!response.write(`${csv}\r\n`)) await new Promise<void>(resolve => response.once('drain', resolve));
    }
    response.end();
  }

  @Get(':id/receipt')
  @Roles(UserRole.Investor)
  @Header('Cache-Control', 'no-store')
  receipt(@CurrentUser() user: CurrentAccount, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid investment ID');
    return this.investments.getReceipt(new Types.ObjectId(user.id), new Types.ObjectId(id));
  }
}

@Controller('portfolio')
@UseGuards(SessionGuard)
export class PortfolioController {
  constructor(private readonly investments: InvestmentsService) {}

  @Get('me')
  @Roles(UserRole.Investor)
  @Header('Cache-Control', 'no-store')
  getMine(@CurrentUser() user: CurrentAccount) {
    return this.investments.getPortfolio(new Types.ObjectId(user.id));
  }
}
