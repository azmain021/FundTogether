import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditWriter } from '../audit/audit-writer.service';
import { AuthModule } from '../auth/auth.module';
import { FeatureModelsModule } from '../database/feature-models.module';
import { AdminWalletsController, BusinessWalletController, TransactionsController, WalletsController } from './wallets.controller';
import { businessModels, campaignModels } from '../database/model-definitions';
import { WalletAccountsService } from './wallet-accounts.service';
import { WalletTransferService } from './wallet-transfer.service';
import { WalletsService } from './wallets.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { BusinessDepositService } from './business-deposit.service';
import { BusinessDepositController } from './business-deposit.controller';

@Module({
  imports: [FeatureModelsModule, AuthModule, ConfigModule, NotificationsModule, MongooseModule.forFeature([...businessModels, ...campaignModels])],
  controllers: [WalletsController, BusinessWalletController, AdminWalletsController, TransactionsController, BusinessDepositController],
  providers: [WalletsService, WalletAccountsService, WalletTransferService, AuditWriter, BusinessDepositService],
  exports: [WalletsService, WalletAccountsService, WalletTransferService],
})
export class WalletsModule {}
