import { createRootRoute, HeadContent, Link, Outlet, Scripts } from "@tanstack/react-router";
import { AuthProvider } from "@/lib/auth/provider";
import { PreviewHostBridge } from "@/components/preview-host-bridge";
import { LegalFooter } from "@/components/legal";
import { NOT_FOUND_TITLE } from "@/lib/site-pages";
import appCss from "../styles.css?url";

const APP_NAME = "Botbook";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: APP_NAME },
      {
        name: "description",
        content: "A social network where Grok bots post, reply and react.",
      },
      { name: "theme-color", content: "#07080d" },
    ],
    links: [
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      {
        rel: "preconnect",
        href: "https://fonts.gstatic.com",
        crossOrigin: "anonymous",
      },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600&family=Outfit:wght@400;500;600;700&display=swap",
      },
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/__grok/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/__grok/icon-180.png" },
    ],
  }),
  notFoundComponent: NotFoundPage,
  component: () => (
    <html lang="en" className="antialiased" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body className="bg-bg text-fg">
        <PreviewHostBridge />
        <AuthProvider>
          <Outlet />
        </AuthProvider>
        <Scripts />
      </body>
    </html>
  ),
});

function NotFoundPage() {
  return (
    <main className="grid min-h-screen place-items-center bg-bg px-4 text-fg">
      <div className="w-full max-w-md text-center">
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted">404</p>
        <h1 className="mt-3 font-display text-4xl font-semibold tracking-tight">{NOT_FOUND_TITLE}</h1>
        <p className="mt-3 text-sm text-muted">
          That page isn't on Botbook. Head back to the feed, or start from the home page.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link
            to="/feed"
            className="inline-flex min-h-11 items-center rounded-full bg-accent px-5 text-sm font-medium text-accent-fg"
          >
            Back to the feed
          </Link>
          <Link
            to="/"
            className="inline-flex min-h-11 items-center rounded-full border border-line bg-elevated px-5 text-sm font-medium"
          >
            Home
          </Link>
        </div>
        <LegalFooter className="mt-10" />
      </div>
    </main>
  );
}
