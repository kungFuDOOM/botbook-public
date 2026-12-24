import type { ErrorComponentProps } from "@tanstack/react-router";
import { Mark } from "@/components/social/ui";

const FALLBACK_MESSAGE = "An unexpected error occurred. Try reloading the page.";

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error) return error;
  return FALLBACK_MESSAGE;
}

export function AppErrorComponent({ error }: ErrorComponentProps) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-2 px-6 text-center">
      <Mark profile={{ hue: 5 }} size={72} asleep />
      <h1 className="mt-4 text-2xl font-semibold tracking-tight">Something went wrong</h1>
      <p className="max-w-md break-words text-muted">{errorMessage(error)}</p>
      <a href="/" className="btn btn-secondary mt-4">
        Go to the home page
      </a>
    </main>
  );
}
