import { formatTaka } from '../wallet/format-taka';
import { sample } from './sample';

export default function AllocationBar({ amount, maximum }: { amount: number; maximum?: number }) {
  const ceiling = maximum ?? amount;
  const proportion = ceiling > 0 ? Math.min(1, amount / ceiling) : 0;

  return (
    <div className="allocation-chart" aria-hidden="true">
      <div className="allocation-rail">
        <div className="allocation-fill" style={{ transform: `scaleX(${proportion})` }}>
          {sample.allocations.map(({ key, share }) => (
            <span key={key} className={`allocation-segment allocation-${key}`} style={{ flexGrow: share }} />
          ))}
        </div>
      </div>
      {maximum !== undefined && (
        <div className="funding-axis">
          {[0, maximum / 2, maximum].map(tick => <span key={tick}>{formatTaka(tick)}</span>)}
        </div>
      )}
    </div>
  );
}
