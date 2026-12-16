import { useCallback, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { getAuditTimeline, type AuditEvent } from '../api/audit';
import AuditEventList from './AuditEventList';

type Target = { type: AuditEvent['entityType']; id: string; label: string };

function Timeline({ target }: { target: Target }) {
  const [page, setPage] = useState(1);
  const { type, id } = target;
  const load = useCallback((signal: AbortSignal) => getAuditTimeline(type, id, page, signal), [type, id, page]);
  return <AuditEventList load={load} onPageChange={setPage} />;
}

export default function AuditRecordTabs({ target, documents = [], children }: { target: Target; documents?: Target[]; children: ReactNode }) {
  const location = useLocation();
  const reviewParams = new URLSearchParams(location.search);
  const history = reviewParams.get('tab') === 'history';
  reviewParams.delete('tab');
  const historyParams = new URLSearchParams(reviewParams);
  historyParams.set('tab', 'history');
  const [selectedId, setSelectedId] = useState(target.id);
  const selected = documents.find(document => document.id === selectedId) ?? target;
  const tab = 'border-b-2 px-2 py-3 text-sm font-bold';
  const active = 'border-[#047857] text-[#047857]';
  const idle = 'border-transparent text-[#526B82] hover:text-[#047857]';

  return <>
    <nav aria-label="Record sections" className="my-4 flex gap-4 border-b border-[#DCE5EB]">
      <Link to={{ pathname: location.pathname, search: reviewParams.toString() }} preventScrollReset aria-current={!history ? 'page' : undefined} className={`${tab} ${history ? idle : active}`}>Review</Link>
      <Link to={{ pathname: location.pathname, search: historyParams.toString() }} preventScrollReset aria-current={history ? 'page' : undefined} className={`${tab} ${history ? active : idle}`}>History</Link>
    </nav>
    <div hidden={history}>{children}</div>
    {history && <section aria-label="Record history">
      {!!documents.length && <label className="mb-4 block text-sm font-semibold">History for
        <select value={selected.id} onChange={event => setSelectedId(event.target.value)} className="mt-2 block max-w-full rounded-xl border border-[#CBD5E1] bg-white px-3 py-2">
          {[target, ...documents].map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>}
      <Timeline key={selected.id} target={selected} />
    </section>}
  </>;
}
