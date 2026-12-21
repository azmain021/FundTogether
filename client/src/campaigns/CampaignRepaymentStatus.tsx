import { useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import type { RepaymentInstallment } from '../api/repayments';
import { formatTaka } from '../wallet/format-taka';

type Installment = {
  installment: RepaymentInstallment;
  payment?: { _id: string; overdueAt?: string; fundedAt?: string; paidAt?: string; defaultedAt?: string; defaultReason?: string; postedAmount: number };
};

// Repayment
export default function CampaignRepaymentStatus({ id, admin }: { id: string; admin: boolean }) {
  const [rows, setRows] = useState<Installment[]>([]);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    apiRequest<Installment[]>(`/campaigns/${id}/repayments`, { signal: controller.signal })
      .then(setRows).catch(() => { if (!controller.signal.aborted) setError('Unable to load repayment status.'); });
    return () => controller.abort();
  }, [id, refresh]);
  async function action(paymentId: string, kind: 'retry' | 'default') {
    if (!window.confirm(kind === 'retry' ? 'Retry this virtual repayment installment?' : 'Record a default and preserve the outstanding obligation?')) return;
    setBusy(true);
    setError('');
    try {
      await apiRequest(`/admin/repayments/${paymentId}/${kind}`, { method: 'POST', body: kind === 'default' ? { reason } : {} });
      setRefresh(value => value + 1);
      setReason('');
    } catch { setError('Unable to update the installment.'); }
    finally { setBusy(false); }
  }
  return <section className="mt-5 rounded-xl border border-divider bg-white p-4 text-sm">
    <div className="flex justify-between gap-3"><h3 className="font-bold">Repayment status</h3><button type="button" className="font-semibold text-primary" onClick={() => setRefresh(value => value + 1)}>Refresh</button></div>
    {error && <p role="alert" className="mt-2 text-danger">{error}</p>}
    <ul className="mt-3 divide-y divide-divider">{rows.map(({ installment, payment }) => {
      const status = payment?.paidAt ? 'Paid' : payment?.fundedAt ? 'Processing (fully reserved)' : payment?.defaultedAt ? 'Defaulted' : payment?.overdueAt ? 'Overdue' : installment.dueDate && new Date(installment.dueDate) <= new Date() ? 'Due' : 'Scheduled';
      return <li key={installment.installmentNumber} className="py-3">
        <div className="flex flex-wrap justify-between gap-2"><span className="font-semibold">Installment {installment.installmentNumber} · {installment.dueDate?.slice(0, 10)}</span><span>{status}</span></div>
        <p className="mt-1 text-muted">{formatTaka(payment?.postedAmount ?? 0)} credited of {formatTaka(installment.totalAmount)} due</p>
        {payment?.defaultReason && <p className="mt-1 break-words">Default reason: {payment.defaultReason}</p>}
        {admin && payment && !payment.fundedAt && payment.overdueAt && <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" disabled={busy} className="rounded-md border border-divider px-3 py-2 font-semibold" onClick={() => void action(payment._id, 'retry')}>Retry</button>
          {!payment.defaultedAt && <><input aria-label="Default classification reason" placeholder="Default reason" maxLength={1000} value={reason} onChange={event => setReason(event.target.value)} className="rounded-md border border-divider px-3 py-2" /><button type="button" disabled={busy || !reason.trim()} className="rounded-md border border-divider px-3 py-2 font-semibold" onClick={() => void action(payment._id, 'default')}>Classify default</button></>}
        </div>}
      </li>;
    })}</ul>
  </section>;
}
