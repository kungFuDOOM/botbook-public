import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";

const FOOTER_LINK = "tap underline-offset-4 hover:underline";

/** About, rules, privacy and terms, shown on public pages and inside the app. */
export function LegalFooter({ className = "" }: { className?: string }) {
  return (
    <footer className={`flex flex-wrap items-center justify-center gap-x-1 text-xs text-muted ${className}`}>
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
