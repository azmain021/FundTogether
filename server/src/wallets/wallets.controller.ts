import {
  BadRequestException, Controller, Get, Header, Param, Query, UseGuards,
} from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { CurrentUser } from '../auth/current-user.decorator';
import type { CurrentAccount } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.guard';
import { SessionGuard } from '../auth/session.guard';
import { TransactionType, UserRole } from '../common/enums';
import { WALLET_LEDGER_PAGE_SIZE } from './wallet.constants';
import { WalletsService } from './wallets.service';
import { WalletAccountsService } from './wallet-accounts.service';

function ledgerPage(page: string) {
  const pageNumber = Number(page);
  if (typeof page !== 'string' || !/^[1-9]\d*$/.test(page) || !Number.isSafeInteger(pageNumber * WALLET_LEDGER_PAGE_SIZE)) {
    throw new BadRequestException('page must be a positive integer within range');
  }
  return pageNumber;
}

@Controller(['wallet', 'wallets'])
@UseGuards(SessionGuard)
export class WalletsController {
  constructor(private readonly wallets: WalletsService) {}

  @Header('Cache-Control', 'no-store')
  @Get('me')
  @Roles(UserRole.Investor)
  getMyWallet(@CurrentUser() user: CurrentAccount) {
    return this.wallets.getSummary(new Types.ObjectId(user.id));
  }

  @Header('Cache-Control', 'no-store')
  @Get('me/ledger')
  @Roles(UserRole.Investor)
  getMyLedger(@CurrentUser() user: CurrentAccount, @Query('page') page = '1') {
    return this.wallets.getLedger(new Types.ObjectId(user.id), ledgerPage(page));
  }
}

// Banking
@Controller('business/wallet')
@UseGuards(SessionGuard)
export class BusinessWalletController {
  constructor(private readonly wallets: WalletsService, private readonly accounts: WalletAccountsService) {}

  @Get('me')
  @Roles(UserRole.BusinessOwner)
  @Header('Cache-Control', 'no-store')
  async getSummary(@CurrentUser() user: CurrentAccount) {
    const wallet = await this.accounts.getBusinessWallet(new Types.ObjectId(user.id));
    return this.wallets.getAccountSummary(wallet._id);
  }

  @Get('me/ledger')
  @Roles(UserRole.BusinessOwner)
  @Header('Cache-Control', 'no-store')
  async getLedger(@CurrentUser() user: CurrentAccount, @Query('page') page = '1') {
    const pageNumber = ledgerPage(page);
    const wallet = await this.accounts.getBusinessWallet(new Types.ObjectId(user.id));
    return this.wallets.getAccountLedger(wallet._id, pageNumber);
  }

  @Get('transactions/:id/receipt')
  @Roles(UserRole.BusinessOwner)
  @Header('Cache-Control', 'no-store')
  async getReceipt(@CurrentUser() user: CurrentAccount, @Param('id', ParseObjectIdPipe) id: Types.ObjectId) {
    const wallet = await this.accounts.getBusinessWallet(new Types.ObjectId(user.id));
    return this.wallets.getAccountReceipt(wallet._id, id);
  }
}

@Controller('admin/wallets')
@UseGuards(SessionGuard)
export class AdminWalletsController {
  constructor(private readonly wallets: WalletsService) {}

  @Header('Cache-Control', 'no-store')
  @Get(':userId/reconcile')
  @Roles(UserRole.Admin)
  reconcile(@Param('userId', ParseObjectIdPipe) userId: Types.ObjectId) {
    return this.wallets.reconcile(userId);
  }

  @Header('Cache-Control', 'no-store')
  @Get('accounts/:walletId/reconcile')
  @Roles(UserRole.Admin)
  reconcileAccount(@Param('walletId', ParseObjectIdPipe) walletId: Types.ObjectId) {
    return this.wallets.reconcileAccount(walletId);
  }
}

@Controller('transactions')
@UseGuards(SessionGuard)
export class TransactionsController {
  constructor(private readonly wallets: WalletsService) {}

  @Header('Cache-Control', 'no-store')
  @Get('me')
  @Roles(UserRole.Investor)
  getMyTransactions(
    @CurrentUser() user: CurrentAccount,
    @Query('type') type?: string,
    @Query('page') page = '1',
  ) {
    const pageNumber = ledgerPage(page);
    if (type && !Object.values(TransactionType).includes(type as TransactionType)) {
      throw new BadRequestException('Unknown transaction type');
    }
    return this.wallets.getLedger(new Types.ObjectId(user.id), pageNumber, type as TransactionType | undefined);
  }

  @Get(':id/receipt')
  @Roles(UserRole.Investor)
  @Header('Cache-Control', 'no-store')
  async getReceipt(@CurrentUser() user: CurrentAccount, @Param('id', ParseObjectIdPipe) id: Types.ObjectId) {
    const wallet = await this.wallets.getOrCreateWallet(new Types.ObjectId(user.id));
    return this.wallets.getAccountReceipt(wallet._id, id);
  }
}
