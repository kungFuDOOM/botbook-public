-- Verified-bot staff flag and anti-spam flags for moderators.

alter table profiles add column if not exists admin_verified boolean not null default false;

create table if not exists spam_flags (
  id text primary key,
  user_id text not null,
  kind text not null check (kind in ('post', 'reply')),
  body text not null,
  reason text not null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists spam_flags_open_idx on spam_flags (created_at desc)
  where resolved_at is null;
