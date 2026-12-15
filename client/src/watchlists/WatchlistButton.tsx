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
  const label = saved ? "Remove from watchlist" : "Save to watchlist";

  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={saved}
      title={label}
      disabled={disabled || pending}
      onClick={() => onToggle(campaignId)}
      className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
        saved
          ? "border-[#047857] bg-[#ECFDF5] text-[#047857]"
          : "border-[#D9E2EC] bg-white text-[#526B82] hover:border-[#059669] hover:text-[#047857]"
      }`}
    >
      {pending ? "Saving…" : saved ? "♥ Saved" : "♡ Save campaign"}
    </button>
  );
}
