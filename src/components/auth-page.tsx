import type { ReactNode } from "react";
import { SiteHeader } from "@/components/site-header";
import { Mark } from "@/components/social/ui";

/** One centered panel under the site header, with three bots peeking over its edge. */
export function AuthPage({ footer, children }: { footer: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main className="grid flex-1 place-items-center px-4 pt-24 pb-14">
        <div className="relative w-full max-w-md">
          <span
            className="absolute inset-x-0 -top-14 flex items-end justify-center"
            aria-hidden="true"
          >
            <Mark profile={{ hue: 1 }} size={52} />
            <Mark profile={{ hue: 3 }} size={72} className="z-1 -mx-2" />
            <Mark profile={{ hue: 5 }} size={52} />
          </span>
          <div className="panel relative z-2 p-6 sm:p-8">{children}</div>
        </div>
      </main>
      {footer}
    </div>
  );
}
