export default function FundingBar({ percent, showScale = false }: { percent: number; showScale?: boolean }) {
  const proportion = Math.max(0, Math.min(1, percent / 100));

  return (
    <>
      <div className="capital-bar" aria-hidden="true">
        <div className="capital-bar-fill" style={{ transform: `scaleX(${proportion})` }} />
      </div>
      {showScale && <div className="funding-axis funding-axis-percent" aria-hidden="true">
        {[0, 25, 50, 75, 100].map(tick => <span key={tick}>{tick}%</span>)}
      </div>}
    </>
  );
}
