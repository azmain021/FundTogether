import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { getPublishedCampaign } from "../api/campaigns";
import type { PublishedCampaignDetail } from "../api/types";
import FundingBar from "../funding/FundingBar";
import PublicFooter from "../layout/PublicFooter";
import SiteHeader from "../layout/SiteHeader";
import { useSession } from "../auth/session";
import WatchlistButton from "../watchlists/WatchlistButton";
import { useWatchlist } from "../watchlists/use-watchlist";
import { formatTaka } from "../wallet/format-taka";
import InvestmentCheckout from "./InvestmentCheckout";
import CampaignDeadline from "./CampaignDeadline";
import { campaignStatusLabels, useSecondsUntil } from "./campaign-display";

function CampaignPage({ id }: { id: string }) {
  const { user, loading: sessionLoading } = useSession();
  const watchlist = useWatchlist();
  const [campaign, setCampaign] = useState<PublishedCampaignDetail>();
  const [error, setError] = useState("");
  const seconds = useSecondsUntil(campaign?.status === 'active' ? campaign.endsAt : undefined);
  const reachedDeadline = campaign?.status === 'active' && seconds === 0;

  useEffect(() => {
    const request = new AbortController();

    getPublishedCampaign(id, request.signal)
      .then(setCampaign)
      .catch((requestError: unknown) => {
        if (!request.signal.aborted) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "Could not load this campaign.",
          );
        }
      });

    return () => request.abort();
  }, [id]);

  async function refreshCampaign() {
    setCampaign(await getPublishedCampaign(id));
  }

  useEffect(() => {
    if (!reachedDeadline) return;
    const request = new AbortController();
    getPublishedCampaign(id, request.signal).then(current => {
      if (!request.signal.aborted) setCampaign(current);
    }).catch(() => {
      if (!request.signal.aborted) setError('Could not refresh the funding outcome. Reload the page to try again.');
    });
    return () => request.abort();
  }, [id, reachedDeadline]);

  const status = reachedDeadline ? 'expired' : campaign?.status;
  const acceptingInvestments = !reachedDeadline && !!campaign?.acceptingInvestments;

  return (
    <div className="capital-site">
      <SiteHeader />
      <main id="main-content" className="page-container py-7 md:py-10" tabIndex={-1}>
        <Link
          to="/marketplace"
          className="capital-link inline-flex min-h-11 items-center text-sm"
        >
          Back to marketplace
        </Link>

        {error && (
          <p role="alert" className="mt-6 text-sm text-red-700">
            {error}
          </p>
        )}

        {watchlist.enabled && watchlist.error && (
          <p role="alert" className="mt-4 text-sm text-red-700">
            Watchlist: {watchlist.error}
          </p>
        )}

        {!error && !campaign && (
          <p role="status" className="mt-6 text-sm text-[#526B82]">
            Loading campaign…
          </p>
        )}

        {campaign && (
          <div className="capital-arrive mt-5 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,26rem)]">
            <article className="min-w-0 rounded-2xl border border-[#DCE5EB] bg-white p-6 sm:p-8">
              <p className="text-sm font-semibold text-[#047857]">
                {status && campaignStatusLabels[status]}
              </p>

              <div className="mt-2 flex items-start justify-between gap-4">
                <div>
                  <h1 className="capital-heading capital-public-title">
                    {campaign.title}
                  </h1>

                  {campaign.businessSnapshot && (
                    <p className="mt-2 text-sm text-[#526B82]">
                      {campaign.businessSnapshot.name} ·{" "}
                      {campaign.businessSnapshot.district}
                    </p>
                  )}
                </div>

                {watchlist.enabled && (acceptingInvestments || status === 'funded' || watchlist.isSaved(campaign._id)) && (
                  <WatchlistButton
                    campaignId={campaign._id}
                    saved={watchlist.isSaved(campaign._id)}
                    pending={watchlist.updatingId === campaign._id}
                    disabled={!watchlist.ready}
                    onToggle={watchlist.toggle}
                  />
                )}
              </div>

              {status === 'active' && campaign.endsAt && <p className="mt-3 text-sm text-[#485751]">
                <CampaignDeadline deadline={campaign.endsAt} seconds={seconds} />
              </p>}
              <div className="mt-3">
                <div className="flex flex-wrap justify-between gap-2 text-sm font-semibold text-primary tabular-nums">
                  <span>{campaign.fundingStats.percentFunded}% funded{status !== 'active' && ' · Final outcome'}</span>
                  <span>{campaign.fundingStats.purchasedUnits.toLocaleString('en-BD')} units purchased</span>
                </div>
                <div className="mt-2"><FundingBar percent={campaign.fundingStats.percentFunded} showScale /></div>
                <p className="mt-2 text-xs text-[#627D98]">
                  {campaign.fundingStats.uniqueInvestorCount} investors
                </p>
              </div>
              {status === 'expired' && <p className="mt-2 text-sm text-[#485751]">The funding deadline has passed. Investors keep their purchased units and receipts.</p>}

              {acceptingInvestments && !sessionLoading && (!user || user.role === 'investor') && (
                <a className="capital-link mt-4 inline-flex min-h-11 items-center lg:hidden" href="#campaign-checkout" onClick={event => {
                  const checkout = document.getElementById('campaign-checkout');
                  if (!checkout) return;
                  event.preventDefault();
                  checkout.focus();
                }}>{user ? 'Go to virtual purchase' : 'How to buy virtual units'}</a>
              )}

              <p className="mt-5 whitespace-pre-wrap break-words leading-7 text-[#334E68]">
                {campaign.description}
              </p>

              <dl className="mt-6 grid grid-cols-2 gap-4 border-y border-[#DCE5EB] py-5 sm:grid-cols-3">
                <div>
                  <dt className="text-sm text-[#526B82]">
                    Virtual funding target
                  </dt>
                  <dd className="mt-1 font-bold">
                    {formatTaka(campaign.fundingTarget)}
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-[#526B82]">Per virtual unit</dt>
                  <dd className="mt-1 font-bold">
                    {formatTaka(campaign.unitPrice)}
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-[#526B82]">Units remaining</dt>
                  <dd
                    className="mt-1 font-bold"
                    data-testid="campaign-remaining"
                  >
                    {campaign.remainingUnits.toLocaleString("en-BD")}
                  </dd>
                </div>
              </dl>

              <h2 className="mt-6 font-bold">Purpose</h2>
              <p className="mt-1 whitespace-pre-wrap break-words text-[#334E68]">
                {campaign.purpose}
              </p>

              <h2 className="mt-4 font-bold">Use of funds</h2>
              <p className="mt-1 whitespace-pre-wrap break-words text-[#334E68]">
                {campaign.useOfFunds}
              </p>

              {campaign.businessProfile && (
                <section className="mt-8 border-t border-[#DCE5EB] pt-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-xl font-bold">About the business</h2>
                    <span className="rounded-full bg-[#ECFDF5] px-3 py-1 text-xs font-bold text-[#047857]">
                      {campaign.verification.verifiedAt ? 'Verified business' : 'Verification pending'}
                    </span>
                  </div>
                  <p className="mt-3 text-lg font-semibold">{campaign.businessProfile.officialName}</p>
                  <p className="mt-1 text-sm capitalize text-[#526B82]">
                    {campaign.businessProfile.businessType.replaceAll('_', ' ')} · {campaign.businessProfile.sector.replaceAll('_', ' ')} · {campaign.businessProfile.size}
                  </p>
                  <p className="mt-1 text-sm text-[#526B82]">
                    {campaign.businessProfile.address}, {campaign.businessProfile.district}, {campaign.businessProfile.division}
                  </p>
                  <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-[#334E68]">
                    {campaign.businessProfile.description}
                  </p>
                  <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div><dt className="text-xs text-[#627D98]">Established</dt><dd className="font-semibold">{campaign.businessProfile.establishedYear}</dd></div>
                    <div><dt className="text-xs text-[#627D98]">Business size</dt><dd className="font-semibold capitalize">{campaign.businessProfile.size}</dd></div>
                  </dl>
                  {campaign.businessProfile.operatingHistory && (
                    <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-[#334E68]">{campaign.businessProfile.operatingHistory}</p>
                  )}
                  {campaign.businessProfile.website && (
                    <a className="mt-4 inline-block text-sm font-semibold text-[#047857] underline" href={campaign.businessProfile.website} target="_blank" rel="noreferrer">Visit business website</a>
                  )}
                  <div className="mt-5 rounded-xl bg-[#F8FAFC] p-4">
                    <p className="text-sm font-semibold">Verified document types</p>
                    {campaign.verification.verifiedDocumentTypes.length > 0 ? (
                      <ul className="mt-2 flex flex-wrap gap-2">
                        {campaign.verification.verifiedDocumentTypes.map((type) => (
                          <li key={type} className="rounded-full border border-[#DCE5EB] bg-white px-3 py-1 text-xs capitalize text-[#526B82]">{type.replaceAll('_', ' ')}</li>
                        ))}
                      </ul>
                    ) : <p className="mt-1 text-xs text-[#627D98]">No accepted document types are available.</p>}
                    {campaign.verification.verifiedAt && <p className="mt-2 text-xs text-[#627D98]">Verified {new Date(campaign.verification.verifiedAt).toLocaleDateString('en-BD')}</p>}
                  </div>
                </section>
              )}
            </article>

            {user?.role === "investor" && (
              <InvestmentCheckout
                key={user.id}
                campaign={{ ...campaign, acceptingInvestments }}
                investorId={user.id}
                onRefresh={refreshCampaign}
              />
            )}

            {!sessionLoading && !user && acceptingInvestments && (
              <aside id="campaign-checkout" tabIndex={-1} className="rounded-xl border border-divider bg-capital-quiet p-6">
                <h2 className="text-xl font-bold">Buy virtual units</h2>
                <Link
                  to="/login"
                  className="mt-4 inline-block font-semibold text-[#047857]"
                >
                  Log in as an investor
                </Link>
              </aside>
            )}
          </div>
        )}
      </main>
      <PublicFooter />
    </div>
  );
}

export default function PublishedCampaignPage() {
  const { id = "" } = useParams();
  return <CampaignPage key={id} id={id} />;
}
