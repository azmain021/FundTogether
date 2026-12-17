import SiteHeader from "./layout/SiteHeader";
import PublicFooter from "./layout/PublicFooter";
import { useState, type FormEvent } from "react";
import { registerBusinessOwner, registerInvestor } from "./api/auth";
import RecoveryCodeNotice from "./auth/RecoveryCodeNotice";
import { ApiError } from "./api/client";

type IconProps = { className?: string };

const ArrowRight = ({ className = "h-4 w-4" }: IconProps) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    aria-hidden="true"
  >
    <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14m-5-5 5 5-5 5" />
  </svg>
);

const Eye = ({ hidden, className = "h-5 w-5" }: IconProps & { hidden: boolean }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    aria-hidden="true"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"
    />
    <circle cx="12" cy="12" r="2.5" />
    {hidden && <path strokeLinecap="round" d="m4 4 16 16" />}
  </svg>
);

const ShieldCheck = ({ className = "h-5 w-5" }: IconProps) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    aria-hidden="true"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M12 3 5 6v5c0 4.6 2.9 8.1 7 10 4.1-1.9 7-5.4 7-10V6l-7-3Z"
    />
    <path strokeLinecap="round" strokeLinejoin="round" d="m9 12 2 2 4-4" />
  </svg>
);

const steps = [
  {
    number: "01",
    short: "Account",
    title: "Account registration",
    description: "Create your business owner account.",
  },
  {
    number: "02",
    short: "Profile",
    title: "Business profile",
    description: "Tell us about your business.",
  },
  {
    number: "03",
    short: "Documents",
    title: "Document submission",
    description: "Share supporting information.",
  },
  {
    number: "04",
    short: "Campaign",
    title: "Campaign creation",
    description: "Set up your funding campaign.",
  },
];

function TextField({
  id,
  label,
  type = "text",
  autoComplete,
  placeholder,
  value,
  onChange,
}: {
  id: string;
  label: string;
  type?: string;
  autoComplete?: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label htmlFor={id} className="block">
      <span className="mb-2 block text-xs font-bold text-muted">{label}</span>
      <input
        id={id}
        type={type}
        autoComplete={autoComplete}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        required
        className="h-12 w-full rounded-xl border border-divider bg-white px-4 text-sm text-ink outline-none transition placeholder:text-muted focus:border-primary focus:ring-4 focus:ring-focus/10"
      />
    </label>
  );
}

function PasswordField({
  id,
  label,
  autoComplete,
  placeholder,
  value,
  onChange,
}: {
  id: string;
  label: string;
  autoComplete: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <label htmlFor={id} className="block">
      <span className="mb-2 block text-xs font-bold text-muted">{label}</span>
      <span className="relative block">
        <input
          id={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          placeholder={placeholder}
          minLength={8}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          required
          className="h-12 w-full rounded-xl border border-divider bg-white px-4 pr-12 text-sm text-ink outline-none transition placeholder:text-muted focus:border-primary focus:ring-4 focus:ring-focus/10"
        />
        <button
          type="button"
          onClick={() => setVisible(!visible)}
          className="absolute right-0 top-0 grid h-12 w-12 place-items-center text-muted transition-colors hover:text-muted"
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
        >
          <Eye hidden={visible} />
        </button>
      </span>
    </label>
  );
}

export default function BusinessRegistration({ investor = false }: { investor?: boolean }) {
  const accountType = investor ? "Investor" : "Business Owner";
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    password: "",
    confirmPassword: "",
  });
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [message, setMessage] = useState("");
  const [hasError, setHasError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState("");
  const registered = recoveryCode !== "";

  const updateField = (field: keyof typeof form, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    setMessage("");
    setHasError(false);
  };

  // # Business registration
  const submitRegistration = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving || registered) return;
    if (form.password !== form.confirmPassword) {
      setHasError(true);
      setMessage("Your password and confirmation do not match.");
      return;
    }
    if (!acceptedTerms) {
      setHasError(true);
      setMessage("Please accept the terms and conditions to continue.");
      return;
    }
    setHasError(false);
    setMessage("");
    setSaving(true);
    try {
      const register = investor ? registerInvestor : registerBusinessOwner;
      const account = await register({
        fullName: form.fullName,
        email: form.email,
        phone: form.phone,
        password: form.password,
        acceptedTerms,
      });
      setRecoveryCode(account.recoveryCode);
      setForm((current) => ({ ...current, password: "", confirmPassword: "" }));
      setMessage(`Your ${accountType.toLowerCase()} account for ${account.email} has been created.`);
    } catch (error: unknown) {
      setHasError(true);
      setMessage(
        error instanceof ApiError && error.details.length > 0
          ? error.details.join(" ")
          : error instanceof Error
            ? error.message
            : "Could not create your account. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <SiteHeader />

      <main id="main-content" tabIndex={-1}>
        <section className="border-b border-divider bg-white">
          <div className="page-container py-10 text-center sm:py-12">
            <h1 className="capital-heading">
              Create your {accountType.toLowerCase()} account
            </h1>
            <p className="mx-auto mt-4 max-w-[650px] text-base leading-7 text-muted">
              {investor
                ? "Explore funding campaigns with an investor account."
                : "Create your account to set up your business and apply to run a funding campaign."}
            </p>
            {!investor && <p className="mx-auto mt-2 max-w-[600px] text-xs leading-5 text-muted">
              Create your account first. You will add your business details in the next step.
            </p>}
          </div>
        </section>

        <section className="py-10 sm:py-14">
          <div className="page-container">
            {!investor && <div className="mb-8 grid grid-cols-4 overflow-hidden rounded-2xl border border-divider bg-white lg:hidden">
              {steps.map((step, index) => (
                <div
                  key={step.number}
                  className={`relative px-2 py-4 text-center ${index === 0 ? "bg-capital-quiet" : ""}`}
                >
                  <span
                    className={`mx-auto grid h-7 w-7 place-items-center rounded-full text-xs font-bold ${index === 0 ? "bg-primary text-white" : "bg-canvas text-muted"}`}
                  >
                    {step.number}
                  </span>
                  <p
                    className={`mt-2 text-xs font-bold sm:text-xs ${index === 0 ? "text-primary" : "text-muted"}`}
                  >
                    {step.short}
                  </p>
                </div>
              ))}
            </div>}

            <div className={`grid overflow-hidden rounded-xl border border-divider bg-white  ${investor ? "mx-auto max-w-3xl" : "lg:grid-cols-[360px_1fr]"}`}>
              {!investor && <aside className="relative hidden overflow-hidden bg-primary p-10 text-white lg:block">
                <div className="relative">
                  <h2 className="text-2xl font-bold">
                    Register your business
                  </h2>
                  <p className="mt-3 text-sm leading-6 text-white/80">
                    Create an account, add your business details and submit your documents for review.
                  </p>
                  <div className="mt-10">
                    {steps.map((step, index) => (
                      <div key={step.number} className="relative flex gap-4 pb-8 last:pb-0">
                        {index < steps.length - 1 && (
                          <span className="absolute bottom-0 left-[17px] top-9 w-px bg-white/15" />
                        )}
                        <span
                          className={`relative z-10 grid h-9 w-9 shrink-0 place-items-center rounded-full border text-xs font-bold ${index === 0 ? "border-[#5EE0B5] bg-primary text-white" : "border-white/20 bg-white/[.06] text-white/80"}`}
                        >
                          {step.number}
                        </span>
                        <div>
                          <p
                            className={`text-sm font-bold ${index === 0 ? "text-white" : "text-white/75"}`}
                          >
                            {step.title}
                          </p>
                          <p className="mt-1 text-xs leading-5 text-white/70">
                            {step.description}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </aside>}

              <div className="p-6 sm:p-9 lg:p-12">
                <div className="flex flex-col justify-between gap-3 border-b border-divider pb-6 sm:flex-row sm:items-end">
                  <div>
                    <h2 className="text-2xl font-bold text-ink">
                      Account registration
                    </h2>
                    <p className="mt-1 text-sm text-muted">Step 1 of 4</p>
                  </div>
                  <p className="text-xs text-muted">All fields are required</p>
                </div>

                <form onSubmit={submitRegistration} className="mt-7" aria-busy={saving}>
                  <fieldset disabled={saving || registered} className="grid gap-x-5 gap-y-5 sm:grid-cols-2">
                    <TextField
                      id="full-name"
                      label="Full name"
                      autoComplete="name"
                      placeholder="Enter your full name"
                      value={form.fullName}
                      onChange={(value) => updateField("fullName", value)}
                    />
                    <TextField
                      id="email"
                      label="Email address"
                      type="email"
                      autoComplete="email"
                      placeholder="name@business.com"
                      value={form.email}
                      onChange={(value) => updateField("email", value)}
                    />
                    <TextField
                      id="phone"
                      label="Phone number"
                      type="tel"
                      autoComplete="tel"
                      placeholder="+880 1XXX-XXXXXX"
                      value={form.phone}
                      onChange={(value) => updateField("phone", value)}
                    />
                    <PasswordField
                      id="password"
                      label="Password"
                      autoComplete="new-password"
                      placeholder="Minimum 8 characters"
                      value={form.password}
                      onChange={(value) => updateField("password", value)}
                    />
                    <PasswordField
                      id="confirm-password"
                      label="Confirm password"
                      autoComplete="new-password"
                      placeholder="Re-enter your password"
                      value={form.confirmPassword}
                      onChange={(value) => updateField("confirmPassword", value)}
                    />
                  </fieldset>

                  <label className="mt-6 flex cursor-pointer items-start gap-3 rounded-xl border border-divider bg-canvas p-4">
                    <input
                      type="checkbox"
                      disabled={saving || registered}
                      checked={acceptedTerms}
                      onChange={(event) => {
                        setAcceptedTerms(event.target.checked);
                        setMessage("");
                        setHasError(false);
                      }}
                      className="mt-0.5 h-5 w-5 shrink-0 rounded border-divider accent-primary"
                    />
                    <span className="text-xs leading-5 text-muted">
                      I agree to the{" "}
                      <a href="#registration-notice" className="font-bold text-primary">
                        Terms and Conditions
                      </a>.
                    </span>
                  </label>

                  {message && (
                    <div
                      className={`mt-5 rounded-xl border p-4 text-xs font-semibold leading-5 ${hasError ? "border-red-200 bg-red-50 text-error-text" : "border-divider bg-capital-quiet text-primary"}`}
                      role={hasError ? "alert" : "status"}
                      aria-live="polite"
                    >
                      <div className="flex gap-2.5">
                        {!hasError && <ShieldCheck className="h-4 w-4 shrink-0" />}
                        <p>{message}</p>
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={saving || registered}
                    className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-6 text-sm font-bold text-white transition hover:bg-ink disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                  >
                    {saving ? "Creating Account…" : registered ? "Account Created" : "Create Account"} <ArrowRight />
                  </button>
                  {recoveryCode && <RecoveryCodeNotice code={recoveryCode} />}
                  {registered && (
                    <a
                      href="/login?registered=1"
                      className="mt-4 flex items-center gap-2 text-sm font-bold text-primary"
                    >
                      Log in to Continue <ArrowRight />
                    </a>
                  )}
                  <p id="existing-user" className="mt-6 text-sm text-muted">
                    Already have an account?{" "}
                    <a
                      href="/login"
                      className="font-bold text-primary hover:text-primary"
                    >
                      Log in
                    </a>
                  </p>
                </form>
              </div>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
