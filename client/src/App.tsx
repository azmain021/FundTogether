import { useState, type ReactNode } from "react";
import AccountLinks from "./auth/AccountLinks";
import { useSession } from "./auth/session";

type IconProps = { className?: string };

const ArrowRight = ({ className = "h-5 w-5" }: IconProps) => (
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

const ChevronDown = ({ className = "h-4 w-4" }: IconProps) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    aria-hidden="true"
  >
    <path strokeLinecap="round" strokeLinejoin="round" d="m6 9 6 6 6-6" />
  </svg>
);

const Check = ({ className = "h-5 w-5" }: IconProps) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.3"
    aria-hidden="true"
  >
    <path strokeLinecap="round" strokeLinejoin="round" d="m5 12 4 4L19 6" />
  </svg>
);

const Search = ({ className = "h-6 w-6" }: IconProps) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    aria-hidden="true"
  >
    <circle cx="11" cy="11" r="7" />
    <path strokeLinecap="round" d="m16 16 4 4" />
  </svg>
);

const PieChart = ({ className = "h-6 w-6" }: IconProps) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    aria-hidden="true"
  >
    <path strokeLinecap="round" strokeLinejoin="round" d="M11 3a9 9 0 1 0 9 9h-9V3Z" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M15 3.9A9 9 0 0 1 20.1 9H15V3.9Z" />
  </svg>
);

const TrendUp = ({ className = "h-6 w-6" }: IconProps) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    aria-hidden="true"
  >
    <path strokeLinecap="round" strokeLinejoin="round" d="m4 17 6-6 4 4 6-8" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M15 7h5v5" />
  </svg>
);

const Shield = ({ className = "h-5 w-5" }: IconProps) => (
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

const Menu = ({ className = "h-6 w-6" }: IconProps) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    aria-hidden="true"
  >
    <path strokeLinecap="round" d="M4 7h16M4 12h16M4 17h16" />
  </svg>
);

const Close = ({ className = "h-6 w-6" }: IconProps) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    aria-hidden="true"
  >
    <path strokeLinecap="round" d="M6 6l12 12M18 6 6 18" />
  </svg>
);

function Logo({ inverse = false }: { inverse?: boolean }) {
  return (
    <a href="#top" className="inline-flex items-center gap-2.5" aria-label="FundTogether home">
      <span className="relative grid h-9 w-9 place-items-center rounded-xl bg-[#059669] shadow-[0_6px_18px_rgba(5,150,105,.22)]">
        <span className="absolute left-[9px] h-[18px] w-[7px] rounded-[3px] bg-white/85 -rotate-12" />
        <span className="absolute right-[9px] h-[18px] w-[7px] rounded-[3px] bg-white rotate-12" />
      </span>
      <span
        className={`text-[19px] font-bold tracking-[-0.04em] ${inverse ? "text-white" : "text-[#102A43]"}`}
      >
        Fund<span className="text-[#059669]">Together</span>
      </span>
    </a>
  );
}

function Button({
  children,
  href,
  variant = "primary",
  className = "",
}: {
  children: ReactNode;
  href: string;
  variant?: "primary" | "secondary" | "light";
  className?: string;
}) {
  const styles = {
    primary: "bg-[#059669] text-white shadow-[0_10px_24px_rgba(5,150,105,.2)] hover:bg-[#047857]",
    secondary:
      "border border-[#CBD5E1] bg-white text-[#102A43] hover:border-[#94A3B8] hover:bg-[#F8FAFC]",
    light: "bg-white text-[#102A43] shadow-[0_10px_28px_rgba(7,30,53,.16)] hover:bg-[#F0FDF8]",
  };
  return (
    <a
      href={href}
      className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-6 text-sm font-semibold transition-all duration-200 hover:-translate-y-0.5 ${styles[variant]} ${className}`}
    >
      {children}
    </a>
  );
}

export default function App() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, loading, error } = useSession();
  const showFunding = !loading && !error && (!user || user.role === "business_owner");

  const closeMenu = () => setMobileOpen(false);

  return (
    <div id="top" className="min-h-screen overflow-x-hidden bg-white text-[#102A43]">
      <header className="relative z-50 border-b border-[#E7EDF2] bg-white/95 backdrop-blur">
        <div className="page-container flex h-[76px] items-center justify-between">
          <Logo />
          <nav className="hidden items-center gap-9 lg:flex" aria-label="Primary navigation">
            <a href="/marketplace" className="nav-link inline-flex items-center gap-1.5">
              Explore <ChevronDown />
            </a>
            <a href="#how-it-works" className="nav-link">
              How It Works
            </a>
            <a href="#about" className="nav-link">
              About
            </a>
          </nav>
          <div className="hidden items-center gap-5 lg:flex">
            <AccountLinks />
          </div>
          <button
            type="button"
            className="grid h-10 w-10 place-items-center rounded-lg border border-[#D9E2EC] lg:hidden"
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <Close /> : <Menu />}
          </button>
        </div>
        {mobileOpen && (
          <nav
            className="absolute inset-x-0 top-[76px] border-y border-[#E7EDF2] bg-white p-5 shadow-xl lg:hidden"
            aria-label="Mobile navigation"
          >
            <div className="mx-auto flex max-w-[1240px] flex-col gap-1">
              {[
                ["Explore", "/marketplace"],
                ["How It Works", "#how-it-works"],
                ["About", "#about"],
              ].map(([label, href]) => (
                <a
                  key={label}
                  href={href}
                  onClick={closeMenu}
                  className="rounded-lg px-3 py-3 text-sm font-semibold hover:bg-[#F4F8FA]"
                >
                  {label}
                </a>
              ))}
              <AccountLinks mobile />
            </div>
          </nav>
        )}
      </header>

      <main>
        <section className="hero-grid relative overflow-hidden bg-[#F7FAFC]">
          <div className="absolute -right-20 top-10 h-[460px] w-[460px] rounded-full bg-[#DDF6EC]/60 blur-3xl" />
          <div className="page-container relative py-16 text-center sm:py-20 lg:py-24">
            <div className="mx-auto max-w-[720px]">
              <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-[#CDEEE1] bg-[#EDFBF6] px-3.5 py-2 text-xs font-semibold text-[#047857]">
                <span className="h-2 w-2 rounded-full bg-[#10B981] shadow-[0_0_0_4px_rgba(16,185,129,.12)]" />
                A clearer way to discover growing businesses
              </div>
              <h1 className="text-[48px] font-bold leading-[1.06] tracking-[-0.055em] text-[#102A43] sm:text-[60px] lg:text-[68px]">
                Big opportunities. <span className="text-[#059669]">Smaller investments.</span>
              </h1>
              <p className="mx-auto mt-7 max-w-[590px] text-[17px] leading-[1.75] text-[#526B82]">
                Explore business campaigns and learn how to invest in fractional units using a Virtual Balance.
              </p>
              <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row">
                <Button href="/marketplace">
                  Explore Opportunities <ArrowRight />
                </Button>
                {showFunding && <Button href="/business/register" variant="secondary">
                  Raise Funding
                </Button>}
              </div>
              <div className="mt-9 flex flex-wrap justify-center gap-x-7 gap-y-3 text-xs font-medium text-[#526B82]">
                <span className="inline-flex items-center gap-2">
                  <Check className="h-4 w-4 text-[#059669]" /> Virtual Balance
                </span>
                <span className="inline-flex items-center gap-2">
                  <Check className="h-4 w-4 text-[#059669]" /> No real transactions
                </span>
              </div>
            </div>
          </div>
        </section>

        <section id="how-it-works" className="scroll-mt-20 bg-white py-24">
          <div className="page-container">
            <div className="mx-auto max-w-[650px] text-center">
              <p className="eyebrow">Simple by design</p>
              <h2 className="section-title mt-3">How FundTogether works</h2>
              <p className="mt-4 text-[15px] leading-7 text-[#64748B]">
                Learn how to evaluate opportunities and build a Simulated Investment portfolio using
                a Virtual Balance.
              </p>
            </div>
            <div className="relative mt-16 grid gap-8 lg:grid-cols-3">
              <div className="absolute left-[16%] right-[16%] top-8 hidden border-t border-dashed border-[#B8C8D5] lg:block" />
              {[
                {
                  icon: <Search />,
                  number: "01",
                  title: "Explore business campaigns",
                  text: "Browse the marketplace to compare sectors, funding goals and unit prices.",
                },
                {
                  icon: <PieChart />,
                  number: "02",
                  title: "Use your Virtual Balance",
                  text: "Choose fractional units using a Virtual Balance. No real money is deposited or transferred.",
                },
                {
                  icon: <TrendUp />,
                  number: "03",
                  title: "Track Simulated Investments",
                  text: "Follow campaign progress and understand how your simulated selections change over time.",
                },
              ].map((step) => (
                <article
                  key={step.number}
                  className="relative z-10 rounded-[20px] border border-[#E3EAF0] bg-white p-8 text-center shadow-[0_8px_26px_rgba(16,42,67,.05)]"
                >
                  <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl border-8 border-white bg-[#E8F8F2] text-[#059669] shadow-[0_5px_18px_rgba(16,42,67,.08)]">
                    {step.icon}
                  </div>
                  <p className="mt-6 text-[11px] font-bold uppercase tracking-[.14em] text-[#059669]">
                    Step {step.number}
                  </p>
                  <h3 className="mt-2 text-lg font-bold tracking-[-0.02em] text-[#102A43]">
                    {step.title}
                  </h3>
                  <p className="mt-3 text-sm leading-6 text-[#64748B]">{step.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="about" className="bg-[#F2F7F9] py-24">
          <div className="page-container grid items-center gap-14 lg:grid-cols-2">
            <div className="relative">
              <div className="overflow-hidden rounded-[24px] shadow-[0_24px_55px_rgba(16,42,67,.14)]">
                <img
                  src="https://images.unsplash.com/photo-1587241321921-91a834d6d191?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwyfHxzbWFsbCUyMGJ1c2luZXNzJTIwb3duZXJzJTIwc2hvcCUyMHJlc3RhdXJhbnQlMjBiYWtlcnklMjByZW5ld2FibGUlMjBlbmVyZ3klMjBzb2xhciUyMHByb2Zlc3Npb25hbHxlbnwxfHx8fDE3OTQ2NTYzODN8MA&ixlib=rb-4.1.0&q=80&w=1080"
                  alt="Independent business owner in his shop"
                  className="h-[460px] w-full object-cover"
                />
              </div>
            </div>
            <div className="lg:pl-8">
              <p className="eyebrow">Built for shared growth</p>
              <h2 className="section-title mt-3">
                Making Business Investment More Accessible to Everyone
              </h2>
              <p className="mt-5 text-[15px] leading-7 text-[#526B82]">
                FundTogether introduces curious individuals to Bangladesh-based businesses
                through transparent campaign stories and fractional simulations.
              </p>
              <div className="mt-7 space-y-5">
                {[
                  [
                    "Transparent campaign information",
                    "Review business goals, use of funds and simulated progress.",
                  ],
                  [
                    "Opportunities across diverse business sectors",
                    "Discover businesses across sectors such as food, retail and renewable energy.",
                  ],
                  [
                    "Risk-free simulated investment experience",
                    "Explore investment concepts with a Virtual Balance. No real money is deposited or transferred.",
                  ],
                ].map(([title, text]) => (
                  <div key={title} className="flex gap-4">
                    <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#DDF6EC] text-[#059669]">
                      <Check className="h-4 w-4" />
                    </span>
                    <div>
                      <h3 className="text-sm font-bold text-[#102A43]">{title}</h3>
                      <p className="mt-1 text-sm leading-6 text-[#64748B]">{text}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {showFunding && <section id="raise-funding" className="scroll-mt-20 bg-white py-24">
          <div className="page-container">
            <div className="cta-pattern relative overflow-hidden rounded-[28px] bg-[#102A43] px-7 py-14 sm:px-14 lg:px-20 lg:py-16">
              <div className="absolute -right-16 -top-24 h-80 w-80 rounded-full border-[55px] border-white/[.035]" />
              <div className="relative grid items-center gap-10 lg:grid-cols-[1fr_auto]">
                <div className="max-w-[720px]">
                  <p className="text-xs font-bold uppercase tracking-[.16em] text-[#5EE0B5]">
                    For founders and operators
                  </p>
                  <h2 className="mt-4 text-3xl font-bold leading-tight tracking-[-0.04em] text-white sm:text-[40px]">
                    Ready to fund your next chapter?
                  </h2>
                  <p className="mt-4 max-w-[650px] text-[15px] leading-7 text-[#B7C9D8]">
                    Create a campaign to share your business goals and explain how you would use the funds.
                  </p>
                  <div className="mt-6 flex flex-wrap gap-x-6 gap-y-3 text-xs font-medium text-[#D8E5EE]">
                    <span className="inline-flex items-center gap-2">
                      <Check className="h-4 w-4 text-[#5EE0B5]" /> Guided application
                    </span>
                    <span className="inline-flex items-center gap-2">
                      <Check className="h-4 w-4 text-[#5EE0B5]" /> Campaign review
                    </span>
                    <span className="inline-flex items-center gap-2">
                      <Check className="h-4 w-4 text-[#5EE0B5]" /> Clear presentation
                    </span>
                  </div>
                </div>
                <Button href="/business/register" variant="light" className="w-fit">
                  Start your application <ArrowRight />
                </Button>
              </div>
            </div>
          </div>
        </section>}
      </main>

      <footer className="bg-[#0B2135] pt-16 text-[#B7C9D8]">
        <div className="page-container">
          <div className="grid gap-12 border-b border-white/10 pb-14 md:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
            <div>
              <Logo inverse />
              <p className="mt-5 max-w-[330px] text-sm leading-6 text-[#92A9BA]">
                Bringing people and growing businesses together through a transparent, educational
                simulation platform.
              </p>
            </div>
            {[
              ["Platform", ["Explore", "How It Works", ...(showFunding ? ["Raise Funding"] : [])]],
              ["Company", ["About Us", "Our Approach", "Contact"]],
              ["Legal", ["Privacy", "Terms", "Risk Information"]],
            ].map(([heading, links]) => (
              <div key={heading as string}>
                <h3 className="text-sm font-bold text-white">{heading}</h3>
                <ul className="mt-5 space-y-3.5">
                  {(links as string[]).map((link) => (
                    <li key={link}>
                      <a href={link === "Explore" ? "/marketplace" : link === "Raise Funding" ? "#raise-funding" : "#disclaimer"} className="text-sm transition-colors hover:text-white">
                        {link}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div id="disclaimer" className="scroll-mt-20 border-b border-white/10 py-6">
            <div className="flex items-start gap-3 rounded-xl bg-white/[.04] px-4 py-4">
              <Shield className="mt-0.5 h-5 w-5 shrink-0 text-[#5EE0B5]" />
              <p className="text-[11px] leading-5 text-[#92A9BA]">
                <strong className="font-semibold text-[#C8D6E0]">Simulation notice:</strong>{" "}
                FundTogether is a demonstration platform for educational exploration. No real
                investments, banking integrations, financial transactions, guaranteed returns or
                guaranteed business verification are offered. All campaigns, Virtual Balances,
                progress and BDT amounts shown are illustrative, and no real money is transferred.
              </p>
            </div>
          </div>
          <div className="flex flex-col items-center justify-between gap-4 py-7 text-xs sm:flex-row">
            <p>© 2025 FundTogether. All rights reserved.</p>
            <p>Built for opportunity. Designed for clarity.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
