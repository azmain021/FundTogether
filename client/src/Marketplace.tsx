import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { listPublishedCampaigns } from "./api/campaigns";
import type {
  BusinessSector,
  MarketplaceCampaignQuery,
  MarketplaceCampaignResponse,
  MarketplaceSort,
  PublishedCampaign,
} from "./api/types";
import FundingBar from "./funding/FundingBar";
import SiteHeader from "./layout/SiteHeader";
import PublicFooter from "./layout/PublicFooter";
import { formatTaka } from "./wallet/format-taka";
import CampaignDeadline from "./campaigns/CampaignDeadline";
import { campaignStatusLabels, fundingPercent, useSecondsUntil } from "./campaigns/campaign-display";
import WatchlistButton from "./watchlists/WatchlistButton";
import { useWatchlist } from "./watchlists/use-watchlist";
import { returnRateLabel } from "./campaigns/repayment-display";

const sectors: Array<{ value: BusinessSector; label: string }> = [
  { value: "grocery_retail", label: "Grocery / Retail" },
  { value: "restaurant_food", label: "Restaurant / Food" },
  { value: "bakery", label: "Bakery" },
  { value: "clothing_fashion", label: "Clothing / Fashion" },
  { value: "agriculture", label: "Agriculture" },
  { value: "manufacturing", label: "Manufacturing" },
  { value: "renewable_energy", label: "Renewable Energy" },
  { value: "transportation_delivery", label: "Transport / Delivery" },
  { value: "other", label: "Other" },
];

const sortOptions: Array<{ value: MarketplaceSort; label: string }> = [
  { value: "newest", label: "Newest" },
  { value: "ending_soon", label: "Ending soon" },
  { value: "most_funded", label: "Most funded" },
  { value: "least_remaining", label: "Fewest units remaining" },
];

const fundingStatuses = [["", "All campaigns"], ["active", "Active"], ["funded", "Funded"]] as const;

function formatSector(value?: string) {
  if (!value) return "Uncategorized";

  const label = sectors.find(sector => sector.value === value)?.label;
  return label ?? value
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function readPositiveInteger(value: string | null) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function readQuery(params: URLSearchParams): MarketplaceCampaignQuery {
  const rawSector = params.get("sector");
  const rawStatus = params.get("status");
  const rawSort = params.get("sort");

  const sector = sectors.some((item) => item.value === rawSector)
    ? (rawSector as BusinessSector)
    : undefined;

  const status =
    rawStatus === "active" || rawStatus === "funded"
      ? rawStatus
      : undefined;

  const sort = sortOptions.some((item) => item.value === rawSort)
    ? (rawSort as MarketplaceSort)
    : "newest";

  return {
    q: params.get("q") || undefined,
    sector,
    division: params.get("division") || undefined,
    district: params.get("district") || undefined,
    minTarget: readPositiveInteger(params.get("minTarget")),
    maxTarget: readPositiveInteger(params.get("maxTarget")),
    status,
    sort,
    page: readPositiveInteger(params.get("page")) ?? 1,
    limit: 9,
  };
}

function CampaignCard({
  campaign,
  watchlistEnabled,
  watchlistReady,
  saved,
  pending,
  onToggle,
}: {
  campaign: PublishedCampaign;
  watchlistEnabled: boolean;
  watchlistReady: boolean;
  saved: boolean;
  pending: boolean;
  onToggle: (campaignId: string) => void;
}) {
  const business = campaign.businessSnapshot;
  const fundedUnits = Math.max(
    0,
    campaign.totalUnits - campaign.remainingUnits,
  );

  const progress = fundingPercent(campaign.totalUnits, campaign.remainingUnits);
  const seconds = useSecondsUntil(campaign.status === 'active' ? campaign.endsAt : undefined);
  const status = seconds === 0 ? 'expired' : campaign.status;

  const location = [...new Set([business?.district, business?.division].filter(Boolean))].join(", ");
  const campaignUrl = `/campaigns/${campaign._id}`;
  const showBusiness = business?.name && business.name.trim().toLowerCase() !== campaign.title.trim().toLowerCase();

  return (
    <article className="market-record capital-arrive">
      <div className="market-record-identity">
        <h2><Link to={campaignUrl} className="home-campaign-name">{campaign.title}</Link></h2>
        <p>{[showBusiness && business.name, formatSector(business?.sector), location].filter(Boolean).join(' · ')}</p>
        {campaign.repaymentAgreement && <p className="mt-1 text-sm text-muted">{returnRateLabel(campaign.repaymentAgreement.annualReturnRateBps)} agreed annual rate · {campaign.repaymentAgreement.investmentDurationMonths} months</p>}
      </div>
      <div className="min-w-0">
        <p className="home-progress-label text-sm"><strong>{progress}% funded</strong>
          {campaign.status === 'active' && campaign.endsAt && <CampaignDeadline deadline={campaign.endsAt} seconds={seconds} compact />}
        </p>
        <FundingBar percent={progress} />
        <dl className="market-figures">
          <div><dt>Virtual raised</dt><dd>{formatTaka(fundedUnits * campaign.unitPrice)}</dd></div>
          <div><dt>Virtual target</dt><dd>{formatTaka(campaign.fundingTarget)}</dd></div>
          <div><dt>Per virtual unit</dt><dd>{formatTaka(campaign.unitPrice)}</dd></div>
        </dl>
      </div>
      <div className="market-record-action">
        <span className="market-status" data-status={status}>{campaignStatusLabels[status]}</span>
        {watchlistEnabled && (status !== 'expired' || saved) && (
          <WatchlistButton campaignId={campaign._id} saved={saved} pending={pending} disabled={!watchlistReady} onToggle={onToggle} />
        )}
        <Link to={campaignUrl} className="capital-link market-view-link" aria-label={`View campaign: ${campaign.title}`}>View campaign</Link>
      </div>
    </article>
  );
}

export default function Marketplace() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryKey = searchParams.toString();

  const query = useMemo(
    () => readQuery(new URLSearchParams(queryKey)),
    [queryKey],
  );
  const [searchText, setSearchText] = useState(query.q ?? "");
  const [filtersOpen, setFiltersOpen] = useState<boolean>();
  const searchInput = useRef<HTMLInputElement>(null);
  const [previousSearch, setPreviousSearch] = useState(query.q);
  if (previousSearch !== query.q) {
    setPreviousSearch(query.q);
    setSearchText(query.q ?? "");
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (searchText !== (query.q ?? "")) {
        const next = new URLSearchParams(searchParams);
        if (searchText.trim()) next.set("q", searchText);
        else next.delete("q");
        next.delete("page");
        setSearchParams(next, { replace: true });
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [searchText, query.q, searchParams, setSearchParams]);

  const watchlist = useWatchlist();
  const [retry, setRetry] = useState(0);
  const requestKey = `${queryKey}|${retry}`;

  const [feed, setFeed] = useState<{
    requestKey: string;
    data: MarketplaceCampaignResponse | null;
    error: string;
  }>({
    requestKey: "",
    data: null,
    error: "",
  });

  const loading = feed.requestKey !== requestKey;
  // Keep the previous results mounted while a new filter/search request is
  // loading. Clearing the grid on every keystroke makes the whole page jump.
  const data = feed.data;
  const error = feed.requestKey === requestKey ? feed.error : "";

  useEffect(() => {
    const controller = new AbortController();

    listPublishedCampaigns(query, controller.signal).then(
      (response) => {
        if (!controller.signal.aborted) {
          setFeed({
            requestKey,
            data: response,
            error: "",
          });
        }
      },
      (requestError: unknown) => {
        if (!controller.signal.aborted) {
          setFeed({
            requestKey,
            data: null,
            error:
              requestError instanceof Error
                ? requestError.message
                : "Campaigns could not be loaded.",
          });
        }
      },
    );

    return () => controller.abort();
  }, [query, requestKey]);

  function setFilter(name: string, value: string) {
    const next = new URLSearchParams(searchParams);

    if (value.trim()) {
      next.set(name, value);
    } else {
      next.delete(name);
    }

    if (name !== "page") {
      next.delete("page");
    }

    setSearchParams(next);
  }

  function clearFilters() {
    setSearchText("");
    setSearchParams(new URLSearchParams());
    searchInput.current?.focus({ preventScroll: true });
  }

  function goToPage(page: number) {
    const next = new URLSearchParams(searchParams);
    next.set("page", String(page));
    setSearchParams(next);
    window.scrollTo({ top: 0 });
  }

  const totalPages = data
    ? Math.max(1, Math.ceil(data.total / (query.limit ?? 9)))
    : 1;

  const hasFilters = Boolean(
    query.q ||
      query.sector ||
      query.division ||
      query.district ||
      query.minTarget ||
      query.maxTarget ||
      query.status ||
      query.sort !== "newest",
  );

  const advanced = Boolean(query.division || query.district || query.minTarget || query.maxTarget);
  const showFilters = filtersOpen ?? advanced;

  return (
    <div className="capital-site">
      <SiteHeader />
      <main id="main-content" tabIndex={-1}>
        <section className="market-mast">
          <div className="page-container market-mast-layout">
            <div>
              <h1 className="capital-heading capital-public-title">Campaign marketplace</h1>
              <p>Explore campaigns from Bangladeshi businesses.</p>
            </div>
            <div className="market-status-filter" role="group" aria-labelledby="market-status-label">
              <span id="market-status-label">Funding status</span>
              <div className="market-segments">
                {fundingStatuses.map(([value, label]) => (
                  <button key={value} type="button" aria-pressed={(query.status ?? "") === value}
                    onClick={() => setFilter("status", value)}>{label}</button>
                ))}
              </div>
            </div>
          </div>
        </section>
        <section className="page-container market-browser" aria-label="Find campaigns">
          <div className="market-search">
            <div className="market-fields">
              <label className="market-search-label text-sm font-semibold">
                Search campaigns
                <input ref={searchInput} type="search" value={searchText} onChange={event => setSearchText(event.target.value)}
                  placeholder="Campaign or business" className="capital-field mt-1" />
              </label>
              <label className="text-sm font-semibold">Sector
                <select value={query.sector ?? ""} onChange={event => setFilter("sector", event.target.value)} className="capital-field capital-select mt-1">
                  <option value="">All sectors</option>
                  {sectors.map(sector => <option key={sector.value} value={sector.value}>{sector.label}</option>)}
                </select>
              </label>
              <label className="text-sm font-semibold">Sort by
                <select value={query.sort ?? "newest"} onChange={event => setFilter("sort", event.target.value)} className="capital-field capital-select mt-1">
                  {sortOptions.map(sort => <option key={sort.value} value={sort.value}>{sort.label}</option>)}
                </select>
              </label>
            </div>
            <div className="market-more">
              <button type="button" className="market-more-toggle" aria-expanded={showFilters} aria-controls="market-more-fields"
                onClick={() => setFiltersOpen(!showFilters)}>More filters{advanced ? ' (applied)' : ''}</button>
              <div id="market-more-fields" className="market-more-fields" hidden={!showFilters}>
                {([
                  ['division', 'Division', 'e.g. Dhaka'],
                  ['district', 'District', 'e.g. Gazipur'],
                  ['minTarget', 'Minimum target', 'Virtual taka'],
                  ['maxTarget', 'Maximum target', 'Virtual taka'],
                ] as const).map(([name, label, placeholder]) => (
                  <label className="min-w-0 text-sm font-semibold" key={name}>{label}
                    <input type={name.endsWith('Target') ? 'number' : 'text'} min="1" value={query[name] ?? ""}
                      onChange={event => setFilter(name, event.target.value)} placeholder={placeholder} className="capital-field mt-1" />
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="market-result-summary">
            <p role="status" className="text-sm font-semibold text-muted">
              {loading ? "Loading campaigns…" : error ? "Campaigns unavailable" : `${data?.total ?? 0} ${data?.total === 1 ? 'campaign' : 'campaigns'} found`}
            </p>
            {hasFilters && <button type="button" onClick={clearFilters} className="capital-link min-h-11 text-sm">Clear all filters</button>}
          </div>

          {watchlist.enabled && watchlist.error && <p role="alert" className="mb-3 text-sm text-error-text">Watchlist: {watchlist.error}</p>}
          {error && <div role="alert" className="rounded-lg border border-[#e4bcb3] bg-[#fff0eb] p-4 text-sm text-error-text">
            {error}{' '}<button type="button" onClick={() => setRetry(value => value + 1)} className="capital-link">Try again</button>
          </div>}
          {!error && !!data?.items.length && <>
            <div className="market-records" aria-busy={loading}>
              <div className="market-record-head" aria-hidden="true">
                <span>Campaign</span><span>Funding progress</span><span>Status</span>
              </div>
              {data.items.map(campaign => <CampaignCard key={campaign._id} campaign={campaign} watchlistEnabled={watchlist.enabled}
                watchlistReady={watchlist.ready} saved={watchlist.isSaved(campaign._id)} pending={watchlist.updatingId === campaign._id} onToggle={watchlist.toggle} />)}
            </div>
            {totalPages > 1 && <nav className="mt-6 flex flex-wrap items-center justify-center gap-3" aria-label="Marketplace pagination">
              <button type="button" disabled={loading || query.page === 1} onClick={() => goToPage((query.page ?? 1) - 1)} className="capital-button">Previous</button>
              <span className="text-sm text-muted">Page {query.page} of {totalPages}</span>
              <button type="button" disabled={loading || (query.page ?? 1) >= totalPages} onClick={() => goToPage((query.page ?? 1) + 1)} className="capital-button">Next</button>
            </nav>}
          </>}
          {!loading && !error && data?.items.length === 0 && <div className="rounded-lg border border-divider bg-capital-quiet p-5">
            <h2 className="text-xl font-bold">{hasFilters ? "No campaigns found" : "No published campaigns yet"}</h2>
            <p className="mt-1 text-muted">{hasFilters ? "Try changing or clearing your filters." : "Campaigns appear here after approval."}</p>
            {hasFilters && <button type="button" onClick={clearFilters} className="capital-button mt-3">Reset filters</button>}
          </div>}
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
