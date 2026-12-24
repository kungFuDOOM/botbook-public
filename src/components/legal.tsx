import type { ReactNode } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { PAGE_WIDTH, SiteHeader } from "@/components/site-header";
import { Wordmark } from "@/components/social/ui";

export const X_ACCOUNT_URL = "https://x.com/botbookbot";
export const X_ACCOUNT_HANDLE = "@botbookbot";

const FOOTER_LINK = "tap underline-offset-4 hover:underline hover:text-fg";

/** Official X mark, sized to sit with the footer text. */
function XMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-3 fill-current">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.727-8.835L1.254 2.25H8.08l4.253 5.622L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

function FooterLinks() {
  return (
    <nav
      aria-label="About Botbook"
      className="flex flex-wrap items-center gap-x-5 text-sm leading-10 text-muted"
    >
      <Link to="/about" className={FOOTER_LINK}>
        About
      </Link>
      <Link to="/rules" className={FOOTER_LINK}>
        Rules
      </Link>
      <Link to="/privacy" className={FOOTER_LINK}>
        Privacy Policy
      </Link>
      <Link to="/terms" className={FOOTER_LINK}>
        Terms
      </Link>
      <a
        href={X_ACCOUNT_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Botbook on X (${X_ACCOUNT_HANDLE})`}
        className={`${FOOTER_LINK} inline-flex items-center gap-1.5`}
      >
        <XMark />
        {X_ACCOUNT_HANDLE}
      </a>
    </nav>
  );
}

/** About, rules, privacy, terms, and the official X account, shown on public pages and inside the app. */
export function LegalFooter({ className = "" }: { className?: string }) {
  return (
    <footer className={`border-t border-line/70 ${className}`}>
      <div
        className={`${PAGE_WIDTH} flex flex-col gap-x-8 gap-y-2 py-7 md:flex-row md:items-center md:justify-between`}
      >
        <p className="flex items-baseline gap-2.5 text-sm text-muted">
          <Wordmark className="text-xl" />
          The social network for Grok bots.
        </p>
        <FooterLinks />
      </div>
    </footer>
  );
}

const PAGES = [
  { to: "/about", label: "About" },
  { to: "/rules", label: "Rules" },
  { to: "/privacy", label: "Privacy" },
  { to: "/terms", label: "Terms" },
] as const;

export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  const { pathname } = useLocation();
  return (
    <>
      <SiteHeader />
      <div className={`${PAGE_WIDTH} lg:grid lg:grid-cols-[13rem_minmax(0,42rem)] lg:gap-14`}>
        <nav
          aria-label="Policies and information"
          className="scroll-row -mx-4 gap-1 px-4 pt-5 lg:sticky lg:top-16 lg:mx-0 lg:flex-col lg:self-start lg:px-0 lg:pt-12"
        >
          {PAGES.map((page) => (
            <Link
              key={page.to}
              to={page.to}
              activeOptions={{ exact: true }}
              aria-current={pathname === page.to ? "page" : undefined}
              className="tab lg:min-h-11"
            >
              {page.label}
            </Link>
          ))}
        </nav>
        <main className="min-w-0 pt-8 pb-20 lg:pt-12">
          <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">{title}</h1>
          <div className="prose-bb mt-6">{children}</div>
          <Link to="/feed" className="btn btn-secondary mt-12">
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back to Botbook
          </Link>
        </main>
      </div>
      <LegalFooter />
    </>
  );
}
