import { useCallback, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { auditActions, auditEntityTypes, getAuditEvents } from '../api/audit';
import AccountLinks from '../auth/AccountLinks';
import AuditEventList from './AuditEventList';
import { auditLabel } from './audit-label';

const input = 'mt-2 block w-full rounded-xl border border-[#CBD5E1] bg-white px-3 py-2.5 font-normal';
const idPattern = '[0-9a-fA-F]{24}';

export default function AdminAuditTrail() {
  const [params, setParams] = useSearchParams();
  const query = params.toString();
  const load = useCallback((signal: AbortSignal) => getAuditEvents(new URLSearchParams(query), signal), [query]);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = new URLSearchParams();
    for (const [name, value] of new FormData(event.currentTarget)) {
      if (typeof value === 'string' && value.trim()) next.set(name, value.trim());
    }
    setParams(next);
  }

  const formKey = ['actorId', 'action', 'entityType', 'entityId', 'from', 'to'].map(key => params.get(key) ?? '').join(':');
  return <div className="min-h-screen bg-[#F6F9FB] text-[#102A43]">
    <header className="border-b border-[#DCE5EB] bg-white">
      <div className="page-container flex min-h-16 flex-wrap items-center justify-between gap-4 py-3">
        <Link to="/admin" className="text-xl font-bold">Fund<span className="text-[#059669]">Together</span></Link>
        <AccountLinks />
      </div>
    </header>
    <main className="page-container py-10 sm:py-14">
      <Link to="/admin" className="text-sm font-bold text-[#047857]">Back to administrator account</Link>
      <h1 className="mt-3 text-3xl font-bold tracking-tight">Administrative audit trail</h1>
      <form key={formKey} onSubmit={applyFilters} className="mt-6 grid gap-4 rounded-3xl border border-[#DCE5EB] bg-white p-5 text-sm font-semibold sm:grid-cols-2 sm:p-7 lg:grid-cols-3">
        <label>Actor ID<input name="actorId" defaultValue={params.get('actorId') ?? ''} pattern={idPattern} title="24-character MongoDB ID" className={input} /></label>
        <label>Action<select name="action" defaultValue={params.get('action') ?? ''} className={input}>
          <option value="">All actions</option>{auditActions.map(action => <option key={action} value={action}>{auditLabel(action)}</option>)}
        </select></label>
        <label>Entity type<select name="entityType" defaultValue={params.get('entityType') ?? ''} className={input}>
          <option value="">All entity types</option>{auditEntityTypes.map(type => <option key={type} value={type}>{auditLabel(type)}</option>)}
        </select></label>
        <label>Entity ID<input name="entityId" defaultValue={params.get('entityId') ?? ''} pattern={idPattern} title="24-character MongoDB ID" className={input} /></label>
        <label>From (UTC)<input name="from" type="date" defaultValue={params.get('from') ?? ''} className={input} /></label>
        <label>To (UTC)<input name="to" type="date" defaultValue={params.get('to') ?? ''} className={input} /></label>
        <div className="flex flex-wrap items-center gap-4 sm:col-span-2 lg:col-span-3">
          <button type="submit" className="rounded-xl bg-[#047857] px-5 py-2.5 font-bold text-white hover:bg-[#065F46]">Apply filters</button>
          <button type="button" onClick={event => { event.currentTarget.form?.reset(); setParams({}); }} className="font-semibold text-[#047857] hover:underline">Clear filters</button>
        </div>
      </form>
      <section aria-label="Audit events" className="mt-6 rounded-3xl border border-[#DCE5EB] bg-white px-5 py-2 sm:px-7">
        <AuditEventList load={load} onPageChange={page => {
          const next = new URLSearchParams(params);
          next.set('page', String(page));
          setParams(next);
        }} />
      </section>
    </main>
  </div>;
}
