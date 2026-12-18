import { Connection, Model, Types } from 'mongoose';
import type { ClientSession } from 'mongoose';
import { AuditWriter } from '../audit/audit-writer.service';
import { Transaction } from './schemas/transaction.schema';
import { WalletTransfer } from './schemas/transfer.schema';
import { Wallet } from './schemas/wallet.schema';
import { WalletTransferService } from './wallet-transfer.service';

describe('Internal transfer validation', () => {
  const session = { inTransaction: () => true } as ClientSession;
  const sourceWalletId = new Types.ObjectId();
  const destinationWalletId = new Types.ObjectId();
  const input = { sourceWalletId, destinationWalletId, amount: 100, reference: 'test:transfer' };
  const findOne = jest.fn();
  const service = new WalletTransferService({} as Model<Wallet>, {} as Model<Transaction>,
    { findOne: () => ({ session: () => ({ exec: findOne }) }) } as unknown as Model<WalletTransfer>,
    {} as Connection, {} as AuditWriter);

  beforeEach(() => jest.resetAllMocks());

  it.each([0, -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])('rejects invalid amount %s', async amount => {
    await expect(service.transfer({ ...input, amount }, session)).rejects.toMatchObject({ status: 409 });
    expect(findOne).not.toHaveBeenCalled();
  });

  it('requires a transaction and rejects transfers to the same account', async () => {
    await expect(service.transfer(input, { inTransaction: () => false } as ClientSession)).rejects.toThrow('active transaction');
    await expect(service.transfer({ ...input, destinationWalletId: sourceWalletId }, session)).rejects.toMatchObject({ status: 409 });
  });

  it('replays identical transfers and rejects changing a used reference', async () => {
    findOne.mockResolvedValue(input);
    await expect(service.transfer(input, session)).resolves.toEqual(input);
    await expect(service.transfer({ ...input, amount: 101 }, session)).rejects.toMatchObject({ status: 409 });
  });
});
