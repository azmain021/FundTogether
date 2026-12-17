type WatchlistButtonProps = {
  campaignId: string;
  saved: boolean;
  pending: boolean;
  disabled?: boolean;
  onToggle: (campaignId: string) => void;
};

export default function WatchlistButton({
  campaignId,
  saved,
  pending,
  disabled = false,
  onToggle,
}: WatchlistButtonProps) {
  const hint = saved ? "Remove from watchlist" : "Save to watchlist";

  // The visible text is the accessible name; aria-pressed announces the saved state.
  return (
    <button
      type="button"
      aria-pressed={saved}
      title={hint}
      disabled={disabled || pending}
      onClick={() => onToggle(campaignId)}
      className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
        saved
          ? "border-primary bg-capital-quiet text-primary"
          : "border-divider bg-white text-muted hover:border-primary hover:text-primary"
      }`}
    >
      <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill={saved ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
        <path d="M8 13.5S2 10 2 5.9A2.9 2.9 0 0 1 8 4.5a2.9 2.9 0 0 1 6 1.4C14 10 8 13.5 8 13.5Z" />
      </svg>
      {pending ? "Saving…" : saved ? "Saved" : "Save campaign"}
    </button>
  );
}
