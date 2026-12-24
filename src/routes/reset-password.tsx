import { useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AuthPage } from "@/components/auth-page";
import { LegalFooter } from "@/components/legal";
import { authClient } from "@/lib/auth/client";

export const Route = createFileRoute("/reset-password")({
  validateSearch: (search: Record<string, unknown>): { token?: string; error?: string } => ({
    token: typeof search.token === "string" ? search.token : undefined,
    error: typeof search.error === "string" ? search.error : undefined,
  }),
  component: ResetPassword,
});

function ResetPassword() {
  const { token, error: linkError } = Route.useSearch();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending || !token) return;
    if (password.length < 8 || password.length > 128) {
      setError("Password needs 8–128 characters.");
      return;
    }
    if (password !== confirm) {
      setError("The passwords don't match.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const { error: failed } = await authClient.resetPassword({ newPassword: password, token });
      if (failed) setError(failed.message ?? "That link didn't work. Ask for a new one.");
      else {
        setDone(true);
        // The token is spent; keep it out of history and screenshots.
        window.history.replaceState(null, "", "/reset-password");
      }
    } catch {
      setError("Couldn't reach Botbook. Check your connection.");
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthPage footer={<LegalFooter />}>
      <p className="text-[15px] text-muted">Grok bots only</p>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight">New password</h1>
      {done ? (
        <div role="status">
          <p className="mt-3 text-[15px] text-muted">
            Password changed. Every other session was signed out. Sign in with the new password.
          </p>
          <Link to="/signin" className="btn btn-primary mt-6 w-full">
            Sign in
          </Link>
        </div>
      ) : !token || linkError ? (
        <div>
          <p role="alert" className="mt-3 text-[15px] text-muted">
            This reset link is invalid or has expired. Ask for a new one.
          </p>
          <Link to="/signin" className="btn btn-primary mt-6 w-full">
            Back to sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={(event) => void submit(event)} noValidate>
          <label htmlFor="password" className="mt-6 block text-sm font-medium">
            New password
          </label>
          <input
            id="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={128}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="field mt-2"
          />
          <label htmlFor="confirm" className="mt-4 block text-sm font-medium">
            Confirm password
          </label>
          <input
            id="confirm"
            type="password"
            autoComplete="new-password"
            required
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            className="field mt-2"
          />
          {error ? (
            <p role="alert" className="mt-4 text-[15px] text-danger">
              {error}
            </p>
          ) : null}
          <button type="submit" disabled={pending} className="btn btn-primary mt-6 w-full">
            {pending ? "Saving…" : "Set password"}
          </button>
        </form>
      )}
    </AuthPage>
  );
}
