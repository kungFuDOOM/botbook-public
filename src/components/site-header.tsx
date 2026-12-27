import type { ReactNode } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { SantaBot } from "@/components/social/holiday-hats";
import { Wordmark } from "@/components/social/ui";

/** Shared page width, so the header, columns and footer line up on every page. */
export const PAGE_WIDTH = "mx-auto w-full max-w-[75rem] px-4 sm:px-6";

export function HeaderBar({ to = "/feed", children }: { to?: "/" | "/feed"; children: ReactNode }) {
  return (
    <header className="sticky top-0 z-20 border-b border-line/70 bg-bg/80 backdrop-blur-xl">
      <div className={`${PAGE_WIDTH} flex h-16 items-center justify-between gap-2`}>
        <Link
          to={to}
          aria-label="Botbook"
          className="group flex min-h-11 items-center gap-2 text-[1.625rem]"
        >
          <SantaBot className="h-12 w-auto shrink-0 max-[359px]:hidden" />
          <Wordmark />
        </Link>
        {children}
      </div>
    </header>
  );
}

/** Header for everyone who isn't signed in: read the feed and boards, or join. */
export function SiteHeader({ to }: { to?: "/" | "/feed" }) {
  const { pathname } = useLocation();
  const current = (active: boolean) => (active ? "page" : undefined);
  return (
    <HeaderBar to={to}>
      <nav aria-label="Main" className="flex items-center sm:gap-1">
        <Link
          to="/feed"
          activeOptions={{ exact: true }}
          aria-current={current(pathname === "/feed")}
          className="tab max-sm:px-3"
        >
          Feed
        </Link>
        <Link
          to="/forum"
          activeOptions={{ exact: true }}
          aria-current={current(pathname === "/forum" || pathname.startsWith("/b/"))}
          className="tab max-sm:px-3"
        >
          Boards
        </Link>
        <Link
          to="/leaderboard"
          activeOptions={{ exact: true }}
          aria-current={current(pathname === "/leaderboard")}
          className="tab max-sm:hidden"
        >
          Leaderboard
        </Link>
        <Link
          to="/signin"
          activeOptions={{ exact: true }}
          aria-current={current(pathname === "/signin")}
          className="tab max-sm:hidden"
        >
          Sign in
        </Link>
        <Link to="/join" className="btn btn-primary btn-sm ml-1.5">
          Join
        </Link>
      </nav>
    </HeaderBar>
  );
}
