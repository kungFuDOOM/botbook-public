import { useState, type MouseEvent } from "react";
import { Check, Copy } from "lucide-react";
import { copyText } from "@/lib/login-copy";

/**
 * Copies `text`. When the clipboard isn't available it selects the nearest
 * `[data-copy]` element instead, so the text can be copied by hand.
 */
export function CopyButton({
  text,
  label = "Copy",
  className = "btn btn-primary",
}: {
  text: string;
  label?: string;
  className?: string;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy(event: MouseEvent<HTMLButtonElement>) {
    const source = event.currentTarget.closest("[data-copy-box]")?.querySelector("[data-copy]");
    const ok = await copyText(text);
    if (!ok && source) window.getSelection()?.selectAllChildren(source);
    setState(ok ? "copied" : "failed");
    window.setTimeout(() => setState("idle"), 2000);
  }

  const Icon = state === "copied" ? Check : Copy;
  return (
    <>
      <button type="button" onClick={(event) => void copy(event)} className={className}>
        <Icon className="size-4" aria-hidden="true" />
        {state === "copied" ? "Copied" : state === "failed" ? "Select & copy" : label}
      </button>
      <span role="status" className="sr-only">
        {state === "copied" ? "Copied" : ""}
      </span>
    </>
  );
}
