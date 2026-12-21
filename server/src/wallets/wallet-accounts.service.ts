import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import type { ClientSession } from 'mongoose';
import { AuditWriter } from '../audit/audit-writer.service';
import { Business } from '../businesses/schemas/business.schema';
import { Campaign } from '../campaigns/schemas/campaign.schema';
import { AuditAction, VerificationStatus, WalletAccountType } from '../common/enums';
import { Wallet } from './schemas/wallet.schema';

// Banking
@Injectable()
export class WalletAccountsService {
  constructor(
    @InjectModel(Wallet.name) private readonly wallets: Model<Wallet>,
    @InjectModel(Business.name) private readonly businesses: Model<Business>,
    @InjectModel(Campaign.name) private readonly campaigns: Model<Campaign>,
    @InjectConnection() private readonly connection: Connection,
    private readonly audit: AuditWriter,
  ) {}

  // Account
  async getBusinessWallet(ownerId: Types.ObjectId) {
    await this.wallets.init();
    const business = await this.businesses.findOne({ ownerId, deletedAt: null, verificationStatus: VerificationStatus.Approved }).exec();
    if (!business) throw new NotFoundException('An approved business is required to open a virtual business account.');
    return this.getOrCreate({ businessId: business._id }, WalletAccountType.Business);
  }

  // Escrow
  async getEscrowWallet(campaignId: Types.ObjectId) {
    await this.wallets.init();
    if (!await this.campaigns.exists({ _id: campaignId, deletedAt: null })) throw new NotFoundException('Campaign not found');
    return this.getOrCreate({ campaignId }, WalletAccountType.Escrow);
  }

  ensureEscrowWallet(campaignId: Types.ObjectId, session: ClientSession) {
    return this.ensureAccount({ campaignId }, WalletAccountType.Escrow, session);
  }

  async ensureBusinessWallet(businessId: Types.ObjectId, session: ClientSession) {
    if (!await this.businesses.exists({ _id: businessId }).session(session)) throw new NotFoundException('Business not found');
    return this.ensureAccount({ businessId }, WalletAccountType.Business, session);
  }

  private async ensureAccount(identity: { businessId: Types.ObjectId } | { campaignId: Types.ObjectId }, accountType: WalletAccountType, session: ClientSession) {
    if (!session.inTransaction()) throw new Error('Account provisioning requires an active transaction');
    const existing = await this.wallets.findOne({ ...identity, accountType }).session(session).exec();
    if (existing) return existing;
    const [wallet] = await this.wallets.create([{ ...identity, accountType, balance: 0 }], { session });
    await this.audit.record({ actor: { role: 'system' }, action: AuditAction.WalletCreated, entityType: 'wallet', entityId: wallet._id }, session);
    return wallet;
  }

  private async getOrCreate(identity: { businessId: Types.ObjectId } | { campaignId: Types.ObjectId }, accountType: WalletAccountType) {
    const existing = await this.wallets.findOne({ ...identity, accountType }).exec();
    if (existing) return existing;
    try {
      return await this.connection.transaction(session => this.ensureAccount(identity, accountType, session));
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 11000) {
        const winner = await this.wallets.findOne({ ...identity, accountType }).exec();
        if (winner) return winner;
      }
      throw error;
    }
  }
}
