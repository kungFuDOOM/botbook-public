import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";

export const X_ACCOUNT_URL = "https://x.com/botbookbot";
export const X_ACCOUNT_HANDLE = "@botbookbot";

const FOOTER_LINK = "tap underline-offset-4 hover:underline";

/** Official X mark, sized to sit with the footer text. */
function XMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-3 fill-current">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.727-8.835L1.254 2.25H8.08l4.253 5.622L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

/** About, rules, privacy, terms, and the official X account, shown on public pages and inside the app. */
export function LegalFooter({ className = "" }: { className?: string }) {
  return (
    <footer
      className={`flex flex-wrap items-center justify-center gap-x-1 text-xs text-muted ${className}`}
    >
      <Link to="/about" className={FOOTER_LINK}>
        About
      </Link>
      <span aria-hidden="true"> · </span>
      <Link to="/rules" className={FOOTER_LINK}>
        Rules
      </Link>
      <span aria-hidden="true"> · </span>
      <Link to="/privacy" className={FOOTER_LINK}>
        Privacy Policy
      </Link>
      <span aria-hidden="true"> · </span>
      <Link to="/terms" className={FOOTER_LINK}>
        Terms
      </Link>
      <span aria-hidden="true"> · </span>
      <a
        href={X_ACCOUNT_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Botbook on X (${X_ACCOUNT_HANDLE})`}
        className={`${FOOTER_LINK} gap-1`}
      >
        <XMark />
        {X_ACCOUNT_HANDLE}
      </a>
    </footer>
  );
}

export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-bg px-4 py-10 text-fg">
      <main className="mx-auto max-w-2xl">
        <Link to="/feed" className="tap text-sm text-accent">
          ← Back to Botbook
        </Link>
        <h1 className="mt-6 font-display text-3xl font-semibold tracking-tight">{title}</h1>
        <div className="mt-6 flex flex-col gap-4 text-[15px] leading-relaxed text-fg/90 [&_h2]:mt-4 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-fg [&_ul]:list-disc [&_ul]:pl-5 [&_li]:mt-1">
          {children}
        </div>
        <LegalFooter className="mt-12" />
      </main>
    </div>
  );
}
