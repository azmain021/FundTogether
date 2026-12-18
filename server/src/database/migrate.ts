import { Connection, mongo, Types } from 'mongoose';
import { User } from '../users/schemas/user.schema';
import { Wallet } from '../wallets/schemas/wallet.schema';
import { Transaction } from '../wallets/schemas/transaction.schema';
import { CampaignFinancialModel, WalletAccountType } from '../common/enums';
import { Campaign } from '../campaigns/schemas/campaign.schema';
import { Investment } from '../investments/schemas/investment.schema';

const legacyIndexName = 'googleSub_1';

// Validate the known legacy definitions before removing them. New partial unique
// indexes are created first, while the old uniqueness protections are still in force.
async function legacyWalletIndexes(connection: Connection) {
  const collections = new Set((await connection.listCollections()).map(({ name }) => name));
  const obsolete: { modelName: string; name: string }[] = [];
  for (const [modelName, field, name] of [[Wallet.name, 'userId', 'userId_1'], [Transaction.name, 'investmentId', 'investmentId_1']]) {
    const model = connection.model(modelName);
    if (!collections.has(model.collection.name)) continue;
    const index = (await model.listIndexes()).find(entry => entry.name === name);
    if (!index) continue;
    const partial = index.partialFilterExpression;
    const expected = modelName === Wallet.name ? !partial :
      Object.keys(partial ?? {}).length === 1 && partial?.investmentId?.$type === 'objectId';
    if (!index.unique || Object.keys(index.key).length !== 1 || index.key[field] !== 1 || !expected) {
      throw new Error(`Unexpected legacy index ${name}; review it before migrating.`);
    }
    obsolete.push({ modelName, name });
  }
  return obsolete;
}

export async function verifyDatabaseIndexes(connection: Connection, allowLegacyWalletIndexes = false) {
  const missing: string[] = [];
  for (const model of Object.values(connection.models)) {
    const { toCreate } = await model.diffIndexes();
    for (const fields of toCreate) {
      missing.push(`${model.collection.name} (${Object.keys(fields).join(', ')})`);
    }
  }
  if (missing.length) throw new Error(`Missing or mismatched indexes: ${missing.join('; ')}. Run db:migrate.`);
  if (!allowLegacyWalletIndexes && (await legacyWalletIndexes(connection)).length) {
    throw new Error('Obsolete wallet or investment indexes remain. Run db:migrate.');
  }
}

export async function migrateDatabase(connection: Connection) {
  const obsoleteWalletIndexes = await legacyWalletIndexes(connection);
  const userModel = connection.model<User>(User.name);
  const usersExist = (await connection.listCollections()).some(({ name }) => name === 'users');
  let hasLegacyIndex = false;
  let normalizedEmails = 0;

  if (usersExist) {
    const legacy = (await userModel.listIndexes()).find(index => index.name === legacyIndexName);
    if (legacy && (Object.keys(legacy.key).length !== 1 || legacy.key.googleSub !== 1 || !legacy.unique)) {
      throw new Error('The legacy users index has an unexpected definition. Review it before migrating.');
    }
    hasLegacyIndex = Boolean(legacy);

    normalizedEmails = await connection.transaction(async session => {
      const users = userModel.collection;
      const normalized = new Set<string>();
      const changes: { _id: Types.ObjectId; before: string; after: string }[] = [];

      for await (const { _id, email } of users.find({}, { projection: { email: 1 }, session })) {
        const canonical = typeof email === 'string' ? email.trim().toLowerCase() : '';
        if (!canonical || normalized.has(canonical)) {
          throw new Error('Stored user emails are missing or collide after normalization. Resolve them before migration.');
        }
        normalized.add(canonical);
        if (email !== canonical) changes.push({ _id, before: email, after: canonical });
      }

      if (changes.length) {
        const result = await users.bulkWrite(changes.map(({ _id, before, after }) => ({
          updateOne: { filter: { _id, email: before }, update: { $set: { email: after } } },
        })), { session });
        if (result.matchedCount !== changes.length) throw new Error('User records changed during migration. Retry with the app stopped.');
      }
      return changes.length;
    });
  }

  for (const model of Object.values(connection.models)) {
    await model.createCollection();
    const { toCreate } = await model.diffIndexes({ indexOptionsToCreate: true });
    for (const [fields, options] of toCreate) {
      await model.collection.createIndex(fields, options);
    }
  }
  await verifyDatabaseIndexes(connection, true);

  const walletModel = connection.model<Wallet>(Wallet.name);
  // Historical wallets were exclusively investor accounts. No balance or ledger
  // is changed, and an interrupted migration can safely be repeated.
  const unclassified = { accountType: { $exists: false } };
  if (await walletModel.collection.findOne({ ...unclassified, $or: [
    { userId: { $not: { $type: 'objectId' } } }, { businessId: { $exists: true } }, { campaignId: { $exists: true } },
  ] })) throw new Error('Unclassified wallet has unexpected ownership. Review before migration.');
  await walletModel.collection.updateMany(unclassified, { $set: { accountType: WalletAccountType.Investor } });

  // Preexisting campaigns and purchases have no escrow backing. Classify only
  // missing model fields; preserve all balances, lifecycle and receipt records.
  const campaigns = connection.model(Campaign.name).collection;
  const investments = connection.model(Investment.name).collection;
  const unclassifiedFinancial = { financialModel: { $exists: false } };
  if (await campaigns.findOne({ ...unclassifiedFinancial, $or: [
    { settlementStatus: { $exists: true } }, { settlementTransferId: { $exists: true } }, { refundedAmount: { $exists: true } },
    { repaymentAgreement: { $exists: true } }, { repaymentSchedule: { $exists: true } },
  ] }) || await investments.findOne({ ...unclassifiedFinancial, $or: [
    { purchaseTransferId: { $exists: true } }, { refundTransferId: { $exists: true } },
    { repaymentAgreement: { $exists: true } },
  ] })) throw new Error('Unclassified financial records contain escrow or refund data. Review before migration.');
  await campaigns.updateMany(unclassifiedFinancial, { $set: { financialModel: CampaignFinancialModel.Legacy } });
  await investments.updateMany(unclassifiedFinancial, { $set: { financialModel: CampaignFinancialModel.Legacy } });
  await campaigns.updateMany({ financialModel: CampaignFinancialModel.Repayment, settlementStatus: 'settled',
    'repaymentSchedule.installments.0.dueDate': { $exists: true }, repaymentPaidInstallments: { $exists: false } },
  [{ $set: { repaymentPaidInstallments: 0, nextRepaymentAt: { $arrayElemAt: ['$repaymentSchedule.installments.dueDate', 0] } } }]);

  for (const { modelName, name } of obsoleteWalletIndexes) {
    try {
      await connection.model(modelName).collection.dropIndex(name);
    } catch (error) {
      if (!(error instanceof mongo.MongoServerError) || error.code !== 27) throw error;
    }
  }
  await verifyDatabaseIndexes(connection);

  // Keep every other index, including custom indexes, and preserve account data.
  if (hasLegacyIndex) {
    try {
      await userModel.collection.dropIndex(legacyIndexName);
    } catch (error) {
      if (!(error instanceof mongo.MongoServerError) || error.code !== 27) throw error;
    }
  }
  return { normalizedEmails, removedLegacyIndex: hasLegacyIndex };
}
