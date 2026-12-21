// Read-only reconciliation of an explicitly named isolated local demo/load database.
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
async function main() {
  const uri = process.env.MONGODB_URI, database = process.env.MONGODB_DATABASE;
  if (!/^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(uri ?? '') ||
    !/^fundtogether_(final_demo(?:_[a-z0-9]+)?|load_[a-z0-9]+)$/.test(database ?? '')) throw Error('An isolated demonstration or load database is required');
  const db = await mongoose.createConnection(uri, { dbName: database }).asPromise();
  try {
    assert.equal(db.name, database);
    assert((await db.db.admin().command({ hello: 1 })).setName);
    const debitTypes = ['investment_debit', 'transfer_debit', 'business_withdrawal'];
    const creditTypes = ['starter_credit', 'transfer_credit', 'repayment_credit', 'fixture_income', 'business_deposit'];
    const groups = await db.collection('transactions').aggregate([{ $group: { _id: '$walletId', balance: { $sum: {
      $cond: [{ $in: ['$type', creditTypes] }, { $toDecimal: '$amount' }, { $multiply: [-1, { $toDecimal: '$amount' }] }],
    } } } }]).toArray();
    const balances = new Map(groups.map(row => [row._id.toHexString(), BigInt(row.balance.toString())]));
    const wallets = await db.collection('wallets').find().toArray();
    for (const wallet of wallets) {
      assert(Number.isSafeInteger(wallet.balance) && wallet.balance >= 0);
      assert.equal(BigInt(wallet.balance), balances.get(wallet._id.toHexString()) ?? 0n);
      balances.delete(wallet._id.toHexString());
    }
    assert.equal(balances.size, 0, 'Orphan ledger entries');
    const badTypes = await db.collection('transactions').countDocuments({ type: { $nin: [...debitTypes, ...creditTypes] } });
    assert.equal(badTypes, 0);
    // Merge the two indexed, ordered cursors. This avoids a collection scan for
    // each transfer on deployments where the partial ledger index cannot serve a lookup.
    const entries = db.collection('transactions').find({ transferId: { $type: 'objectId' } }).sort({ transferId: 1, type: 1 }).batchSize(2000);
    for await (const transfer of db.collection('transfers').find().sort({ _id: 1 }).batchSize(2000)) {
      const a = await entries.next(), b = await entries.next();
      assert(a && b && a.transferId.equals(transfer._id) && b.transferId.equals(transfer._id), 'Transfer pair missing or out of order');
      const pair = [a, b];
      assert(pair.some(entry => entry.walletId.equals(transfer.sourceWalletId) && entry.amount === transfer.amount &&
        entry.reference === transfer.reference && debitTypes.includes(entry.type)), 'Transfer debit mismatch');
      assert(pair.some(entry => entry.walletId.equals(transfer.destinationWalletId) && entry.amount === transfer.amount &&
        entry.reference === transfer.reference && creditTypes.includes(entry.type)), 'Transfer credit mismatch');
    }
    assert.equal(await entries.next(), null, 'Orphan transfer ledger');
    const deposits = await db.collection('business_deposits').find({ status: 'approved' }).toArray();
    for (const deposit of deposits) {
      const withdrawal = deposit.source === 'simulated_withdrawal';
      const kind = withdrawal ? 'withdrawal' : 'deposit';
      const entry = await db.collection('transactions').findOne({ _id: deposit.transactionId, walletId: deposit.walletId,
        amount: deposit.amount, type: `business_${kind}`, reference: `${kind}:${deposit._id.toHexString()}` });
      assert(entry, `Approved ${kind} without matching ledger entry`);
    }
    const invalidCredits = await db.collection('repayment_credits').aggregate([
      { $lookup: { from: 'repayment_schedules', localField: 'investmentId', foreignField: 'investmentId', as: 'schedule' } },
      { $set: { expected: { $arrayElemAt: [{ $first: '$schedule.installments' }, { $subtract: ['$installmentNumber', 1] }] } } },
      { $match: { $expr: { $ne: ['$amount', '$expected.totalAmount'] } } }, { $limit: 1 },
    ]).toArray();
    assert.equal(invalidCredits.length, 0, 'Repayment credit differs from immutable scheduled amount');
    console.log('PASS', database, 'wallets', wallets.length, 'transfers', await db.collection('transfers').countDocuments(),
      'ledger entries', await db.collection('transactions').countDocuments(), 'approved deposits and withdrawals', deposits.length,
      'repayment credits', await db.collection('repayment_credits').countDocuments());
  } finally { await db.close(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
