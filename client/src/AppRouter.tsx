import React from "react";
import { Route, Routes, useLocation, useNavigate } from "react-router";
import App from "./App";
import CampaignDetails from "./CampaignDetails";
import Marketplace from "./Marketplace";
import SessionGate from "./auth/SessionGate";

const Login = React.lazy(() => import("./Login"));
const AccountTypeSelection = React.lazy(
  () => import("./AccountTypeSelection"),
);
const PasswordRecovery = React.lazy(() => import("./PasswordRecovery"));
const AccountHome = React.lazy(() => import("./auth/AccountHome"));
const AdminOverview = React.lazy(() => import("./auth/AdminOverview"));
const AdminProfileChanges = React.lazy(() => import("./onboarding/AdminProfileChanges"));
const WalletLedgerPage = React.lazy(
  () => import("./wallet/WalletLedgerPage"),
);
const PortfolioPage = React.lazy(() => import("./portfolio/PortfolioPage"));
const InvestmentHistoryPage = React.lazy(() => import("./investments/InvestmentHistoryPage"));
const InvestmentReceiptPage = React.lazy(() => import("./investments/InvestmentReceiptPage"));
const WatchlistPage = React.lazy(
  () => import("./watchlists/WatchlistPage"),
);
const PublishedCampaignPage = React.lazy(
  () => import("./campaigns/PublishedCampaignPage"),
);
const AccountSecurity = React.lazy(() => import("./auth/AccountSecurity"));
const NotificationsPage = React.lazy(() => import("./notifications/NotificationsPage"));
const AdminAuditTrail = React.lazy(() => import("./audit/AdminAuditTrail"));
const AdminReports = React.lazy(() => import("./reports/AdminReports"));
const ReportPrint = React.lazy(() => import("./reports/ReportPrint"));
const BusinessAnalytics = React.lazy(() => import("./analytics/BusinessAnalytics"));
const BusinessRegistration = React.lazy(
  () => import("./BusinessRegistration"),
);
const BusinessOwnerHome = React.lazy(() => import("./auth/BusinessOwnerHome"));
const BusinessProfileSetup = React.lazy(
  () => import("./BusinessProfileSetup"),
);
const BusinessDocumentSubmission = React.lazy(
  () => import("./BusinessDocumentSubmission"),
);
const DocumentReviewStatus = React.lazy(
  () => import("./DocumentReviewStatus"),
);
const CampaignList = React.lazy(() => import("./campaigns/CampaignList"));
const CampaignDraftPage = React.lazy(
  () => import("./campaigns/CampaignDraftPage"),
);
const AdminCampaignReview = React.lazy(
  () => import("./campaigns/AdminCampaignReview"),
);
const AdminBusinessApplications = React.lazy(
  () => import("./onboarding/AdminBusinessApplications"),
);

const appPaths = new Set([
  "/",
  "/marketplace",
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/campaigns/shobuj-bazar",
  "/business",
  "/business/register",
  "/investor/register",
  "/business/profile",
  "/business/documents",
  "/business/review-status",
  "/business/campaigns",
  "/business/analytics",
  "/business/wallet",
  "/investor",
  "/investor/wallet",
  "/investor/portfolio",
  "/investor/history",
  "/investor/watchlist",
  "/admin",
  "/admin/audit-events",
  "/admin/reports",
  "/admin/reports/print",
  "/admin/campaigns",
  "/admin/applications",
  "/admin/profile-changes",
  "/account/security",
  "/notifications",
]);

export default function AppRouter() {
  const location = useLocation();
  const { pathname, hash } = location;
  const scrollQuery = pathname === "/business/analytics" || pathname === "/marketplace" ? "" : location.search;
  const anchorKey = hash ? location.key : "";
  const navigate = useNavigate();

  React.useEffect(() => {
    const handleInternalLink = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      if (!(event.target instanceof Element)) return;

      const anchor = event.target.closest("a");

      if (
        !anchor ||
        anchor.hasAttribute("download") ||
        (anchor.target && anchor.target !== "_self")
      ) {
        return;
      }

      const url = new URL(anchor.href, window.location.href);
      const path = url.pathname.replace(/\/+$/, "") || "/";

      if (url.origin !== window.location.origin || (!appPaths.has(path) && !path.startsWith('/investor/receipts/'))) {
        return;
      }

      event.preventDefault();
      void navigate(`${url.pathname}${url.search}${url.hash}`);
    };

    document.addEventListener("click", handleInternalLink);

    return () => {
      document.removeEventListener("click", handleInternalLink);
    };
  }, [navigate]);

  React.useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      if (!hash) {
        window.scrollTo({ top: 0, behavior: "instant" });
        return;
      }

      let id = hash.slice(1);

      try {
        id = decodeURIComponent(id);
      } catch {
        return;
      }

      const target = document.getElementById(id);
      target?.scrollIntoView();
      if (target?.hasAttribute("tabindex")) target.focus({ preventScroll: true });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [pathname, hash, scrollQuery, anchorKey]);

  const routes = (
    <Routes>
      <Route path="/" element={<App />} />
      <Route path="/marketplace" element={<Marketplace />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<AccountTypeSelection />} />
      <Route path="/forgot-password" element={<PasswordRecovery />} />
      <Route path="/reset-password" element={<PasswordRecovery />} />

      <Route path="/notifications" element={<SessionGate><NotificationsPage /></SessionGate>} />

      <Route
        path="/account/security"
        element={
          <SessionGate>
            <AccountSecurity />
          </SessionGate>
        }
      />

      <Route path="/campaigns/shobuj-bazar" element={<CampaignDetails />} />

      <Route path="/campaigns/:id" element={<PublishedCampaignPage />} />

      <Route
        path="/business/register"
        element={<BusinessRegistration key="owner" />}
      />

      <Route
        path="/investor/register"
        element={<BusinessRegistration key="investor" investor />}
      />

      <Route
        path="/business"
        element={
          <SessionGate roles={["business_owner"]}>
            <BusinessOwnerHome />
          </SessionGate>
        }
      />

      <Route
        path="/business/profile"
        element={
          <SessionGate roles={["business_owner"]}>
            <BusinessProfileSetup />
          </SessionGate>
        }
      />

      <Route
        path="/business/documents"
        element={
          <SessionGate roles={["business_owner"]}>
            <BusinessDocumentSubmission />
          </SessionGate>
        }
      />

      <Route
        path="/business/review-status"
        element={
          <SessionGate roles={["business_owner"]}>
            <DocumentReviewStatus />
          </SessionGate>
        }
      />

      <Route
        path="/business/campaigns"
        element={
          <SessionGate roles={["business_owner"]}>
            <CampaignList />
          </SessionGate>
        }
      />

      <Route
        path="/business/analytics"
        element={
          <SessionGate roles={["business_owner"]}>
            <BusinessAnalytics />
          </SessionGate>
        }
      />

      <Route
        path="/business/wallet"
        element={
          <SessionGate roles={["business_owner"]}>
            <WalletLedgerPage business />
          </SessionGate>
        }
      />

      <Route
        path="/business/campaigns/new"
        element={
          <SessionGate roles={["business_owner"]}>
            <CampaignDraftPage />
          </SessionGate>
        }
      />

      <Route
        path="/business/campaigns/:id"
        element={
          <SessionGate roles={["business_owner"]}>
            <CampaignDraftPage />
          </SessionGate>
        }
      />

      <Route
        path="/investor"
        element={
          <SessionGate roles={["investor"]}>
            <AccountHome />
          </SessionGate>
        }
      />

      <Route
        path="/investor/wallet"
        element={
          <SessionGate roles={["investor"]}>
            <WalletLedgerPage />
          </SessionGate>
        }
      />

      <Route
        path="/investor/portfolio"
        element={
          <SessionGate roles={["investor"]}>
            <PortfolioPage />
          </SessionGate>
        }
      />

      <Route
        path="/investor/history"
        element={
          <SessionGate roles={["investor"]}>
            <InvestmentHistoryPage />
          </SessionGate>
        }
      />

      <Route
        path="/investor/receipts/:id"
        element={
          <SessionGate roles={["investor"]}>
            <InvestmentReceiptPage />
          </SessionGate>
        }
      />

      <Route
        path="/investor/watchlist"
        element={
          <SessionGate roles={["investor"]}>
            <WatchlistPage />
          </SessionGate>
        }
      />

      <Route
        path="/admin"
        element={
          <SessionGate roles={["admin"]}>
            <AdminOverview />
          </SessionGate>
        }
      />

      <Route
        path="/admin/audit-events"
        element={<SessionGate roles={["admin"]}><AdminAuditTrail /></SessionGate>}
      />

      <Route
        path="/admin/reports"
        element={<SessionGate roles={["admin"]}><AdminReports /></SessionGate>}
      />

      <Route
        path="/admin/reports/print"
        element={<SessionGate roles={["admin"]}><ReportPrint /></SessionGate>}
      />

      <Route
        path="/admin/campaigns"
        element={
          <SessionGate roles={["admin"]}>
            <AdminCampaignReview />
          </SessionGate>
        }
      />

      <Route
        path="/admin/campaigns/:id"
        element={
          <SessionGate roles={["admin"]}>
            <AdminCampaignReview />
          </SessionGate>
        }
      />

      <Route
        path="/admin/applications"
        element={
          <SessionGate roles={["admin"]}>
            <AdminBusinessApplications />
          </SessionGate>
        }
      />

      <Route
        path="/admin/profile-changes"
        element={
          <SessionGate roles={["admin"]}>
            <AdminProfileChanges />
          </SessionGate>
        }
      />

      <Route
        path="/admin/applications/:id"
        element={
          <SessionGate roles={["admin"]}>
            <AdminBusinessApplications />
          </SessionGate>
        }
      />

      <Route path="*" element={<App />} />
    </Routes>
  );

  return <div className="route-frame" key={pathname}>{routes}</div>;
}
