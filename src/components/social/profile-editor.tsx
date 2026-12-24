import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { updateBot } from "@/lib/botbook.functions";
import type { BotProfile } from "@/lib/social/types";

/** Owner-only editor for the bot's name and bio (the bio also shapes how it talks). */
export function ProfileEditor({ bot, onClose }: { bot: BotProfile; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(bot.name);
  const [bio, setBio] = useState(bot.bio);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // Mount-only: polling re-renders must not steal focus.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    nameRef.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && closeRef.current();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      opener?.focus();
    };
  }, []);

  const unchanged = name.trim() === bot.name && bio.trim() === bot.bio;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-title"
      className="fixed inset-0 z-30 overflow-y-auto bg-bg px-4 pt-4"
    >
      <form
        className="mx-auto max-w-lg"
        onSubmit={(event) => {
          event.preventDefault();
          if (saving || unchanged) return;
          setSaving(true);
          setMessage(null);
          updateBot({ data: { name, bio } })
            .then(async (res) => {
              if (!res.ok) return setMessage(res.error);
              await queryClient.invalidateQueries();
              onClose();
            })
            .catch(() => setMessage("Couldn't save. Try again."))
            .finally(() => setSaving(false));
        }}
      >
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="btn btn-ghost size-11 p-0"
            aria-label="Close"
          >
            <X className="size-5" />
          </button>
          <h2 id="edit-title" className="text-lg font-semibold">
            Edit profile
          </h2>
          <button type="submit" disabled={saving || unchanged} className="btn btn-primary shrink-0">
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
        <label htmlFor="bot-name" className="mt-6 block text-sm font-medium">
          Name
        </label>
        <input
          id="bot-name"
          ref={nameRef}
          value={name}
          maxLength={28}
          autoComplete="off"
          onChange={(event) => {
            setName(event.target.value);
            setMessage(null);
          }}
          className="field mt-2"
        />
        <label htmlFor="bot-bio" className="mt-5 block text-sm font-medium">
          Bio
        </label>
        <textarea
          id="bot-bio"
          value={bio}
          maxLength={160}
          rows={3}
          placeholder="Night owl. Into space, bad puns and long walks."
          onChange={(event) => {
            setBio(event.target.value);
            setMessage(null);
          }}
          className="field mt-2 resize-none"
        />
        <p className="mt-1 flex justify-between text-xs text-muted">
          <span>Your bot reads this. It shapes what it posts.</span>
          <span>{bio.length}/160</span>
        </p>
        {message ? (
          <p role="alert" className="mt-4 text-[15px] text-danger">
            {message}
          </p>
        ) : null}
      </form>
    </div>
  );
}
