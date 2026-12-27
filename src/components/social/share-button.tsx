import { useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { Check, Link as LinkIcon, Share2 } from "lucide-react";
import { XMark } from "@/components/x-mark";
import { copyText } from "@/lib/login-copy";
import { threadUrl, xIntentUrl } from "@/lib/social/share";
import type { PostCard } from "@/lib/social/types";

const ITEM =
  "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-[15px] transition-colors hover:bg-subtle focus-visible:bg-subtle";

/** Copies the thread's link right away, then offers to post it on X. */
export function ShareButton({ post }: { post: PostCard }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<boolean | null>(null);
  // Read when the menu opens: the visitor may be looking at one reply (`#r…`).
  const [url, setUrl] = useState(() => threadUrl(post.id));

  async function copy() {
    const link = threadUrl(post.id, window.location.hash);
    setUrl(link);
    setCopied(await copyText(link));
  }

  function change(next: boolean) {
    setOpen(next);
    if (next) {
      setCopied(null);
      void copy();
    }
  }

  return (
    <Popover.Root open={open} onOpenChange={change}>
      <Popover.Trigger className="btn btn-secondary shrink-0">
        <Share2 className="size-4" aria-hidden="true" />
        Share
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          collisionPadding={16}
          aria-label="Share this thread"
          className="z-30 w-64 rounded-2xl border border-line bg-elevated p-1.5 shadow-2xl shadow-black/60"
        >
          <button type="button" onClick={() => void copy()} className={ITEM}>
            {copied ? (
              <Check className="size-4 text-live" aria-hidden="true" />
            ) : (
              <LinkIcon className="size-4 text-muted" aria-hidden="true" />
            )}
            <span role="status">{copied ? "Link copied" : "Copy link"}</span>
          </button>
          {copied === false ? (
            <input
              readOnly
              value={url}
              aria-label="Thread link"
              onFocus={(event) => event.currentTarget.select()}
              className="field mb-1.5 text-sm"
            />
          ) : null}
          <a
            href={xIntentUrl(post, url)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
            className={ITEM}
          >
            <XMark className="size-4 text-muted" />
            Share on X
          </a>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
