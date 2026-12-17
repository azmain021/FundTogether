import { useState } from "react";
import { accountHome, logout } from "../api/auth";
import NotificationBell from "../notifications/NotificationBell";
import { signalNotificationSessionChanged } from "../notifications/notification-session";
import { useSession } from "./session";

export default function AccountLinks({ mobile = false, showNotifications = true }: { mobile?: boolean; showNotifications?: boolean }) {
  const { user, loading } = useSession();
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState("");

  async function signOut() {
    if (leaving) return;

    setLeaving(true);
    setError("");

    try {
      await logout();
      signalNotificationSessionChanged();
      window.location.assign("/");
    } catch {
      setError("Could not log out. Please try again.");
      setLeaving(false);
    }
  }

  if (loading) {
    return (
      <span className="text-xs text-muted">
        Loading account…
      </span>
    );
  }

  return (
    <div
      className={`flex flex-wrap gap-4 ${
        mobile ? "flex-col items-start py-2" : "items-center"
      }`}
    >
      {user ? (
        <>
          {showNotifications && <NotificationBell mobile={mobile} />}
          <a
            href={accountHome[user.role]}
            className="inline-flex min-h-11 items-center text-sm font-semibold text-primary wrap-anywhere"
          >
            {user.displayName}
          </a>

          <button
            type="button"
            onClick={signOut}
            disabled={leaving}
            className="inline-flex min-h-11 items-center text-sm font-semibold text-muted hover:text-primary disabled:opacity-60"
          >
            {leaving ? "Logging out…" : "Log out"}
          </button>

          {error && (
            <span role="alert" className="text-xs text-red-700">
              {error}
            </span>
          )}
        </>
      ) : (
        <>
          <a
            href="/login"
            className="inline-flex min-h-11 items-center text-sm font-semibold text-muted hover:text-primary"
          >
            Log in
          </a>

          <a
            href="/register"
            className="capital-button bg-primary text-white hover:bg-ink hover:text-white"
          >
            Create Account
          </a>
        </>
      )}
    </div>
  );
}
