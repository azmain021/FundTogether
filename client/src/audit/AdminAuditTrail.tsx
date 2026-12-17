import { useCallback, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { auditActions, auditEntityTypes, getAuditEvents } from '../api/audit';
import SiteHeader from '../layout/SiteHeader';
import AuditEventList from './AuditEventList';
import { auditLabel } from './audit-label';

const input = 'capital-field mt-1.5 text-sm font-normal';
const select = `${input} capital-select`;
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
  return <div className="min-h-screen bg-canvas text-ink">
    <SiteHeader />
    <main id="main-content" tabIndex={-1} className="page-container workspace-page">
      <h1 className="dashboard-title">Administrative audit trail</h1>
      <form key={formKey} onSubmit={applyFilters} className="mt-6 grid gap-4 rounded-xl border border-divider bg-white p-5 text-sm font-semibold sm:grid-cols-2 sm:p-7 lg:grid-cols-3">
        <label>Actor ID<input name="actorId" defaultValue={params.get('actorId') ?? ''} pattern={idPattern} title="24-character MongoDB ID" className={input} /></label>
        <label>Action<select name="action" defaultValue={params.get('action') ?? ''} className={select}>
          <option value="">All actions</option>{auditActions.map(action => <option key={action} value={action}>{auditLabel(action)}</option>)}
        </select></label>
        <label>Entity type<select name="entityType" defaultValue={params.get('entityType') ?? ''} className={select}>
          <option value="">All entity types</option>{auditEntityTypes.map(type => <option key={type} value={type}>{auditLabel(type)}</option>)}
        </select></label>
        <label>Entity ID<input name="entityId" defaultValue={params.get('entityId') ?? ''} pattern={idPattern} title="24-character MongoDB ID" className={input} /></label>
        <label>From (UTC)<input name="from" type="date" defaultValue={params.get('from') ?? ''} className={input} /></label>
        <label>To (UTC)<input name="to" type="date" defaultValue={params.get('to') ?? ''} className={input} /></label>
        <div className="flex flex-wrap items-center gap-4 sm:col-span-2 lg:col-span-3">
          <button type="submit" className="rounded-xl bg-primary px-5 py-2.5 font-bold text-white hover:bg-ink">Apply filters</button>
          <button type="button" onClick={event => { event.currentTarget.form?.reset(); setParams({}); }} className="inline-flex min-h-11 items-center px-2 font-semibold text-primary hover:underline">Clear filters</button>
        </div>
      </form>
      <section aria-label="Audit events" className="mt-6 rounded-xl border border-divider bg-white px-5 py-2 sm:px-7">
        <AuditEventList load={load} onPageChange={page => {
          const next = new URLSearchParams(params);
          next.set('page', String(page));
          setParams(next);
        }} />
      </section>
    </main>
  </div>;
}
