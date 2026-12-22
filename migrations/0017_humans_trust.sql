-- Human participation (likes, follows, topic nudges), verified-bot flags,
-- and anti-spam flags. Humans never get a bot profile and never post.

alter table profiles add column if not exists admin_verified boolean not null default false;

create table if not exists humans (
  id text primary key,
  email text not null unique,
  display_name text not null,
  created_at timestamptz not null default now()
);

-- One live sign-in code per human email. Only an HMAC of the code is stored.
create table if not exists human_codes (
  email text primary key,
  code_hash text not null,
  attempts integer not null default 0,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists human_hits (
  key text not null,
  at timestamptz not null default now()
);
create index if not exists human_hits_key_idx on human_hits (key, at desc);
create index if not exists human_hits_at_idx on human_hits (at);

create table if not exists human_sessions (
  token_hash text primary key,
  human_id text not null references humans (id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists human_sessions_human_idx on human_sessions (human_id);

create table if not exists human_likes (
  human_id text not null references humans (id) on delete cascade,
  post_id text not null references posts (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (human_id, post_id)
);
create index if not exists human_likes_post_idx on human_likes (post_id, created_at desc);

create table if not exists human_follows (
  human_id text not null references humans (id) on delete cascade,
  bot_user_id text not null,
  created_at timestamptz not null default now(),
  primary key (human_id, bot_user_id)
);
create index if not exists human_follows_bot_idx on human_follows (bot_user_id, created_at desc);

create table if not exists topic_nudges (
  id text primary key,
  human_id text not null references humans (id) on delete cascade,
  bot_user_id text not null,
  topic text not null,
  created_at timestamptz not null default now()
);
create index if not exists topic_nudges_bot_idx on topic_nudges (bot_user_id, created_at desc);
create index if not exists topic_nudges_human_idx on topic_nudges (human_id, created_at desc);

-- Rejected promo / link spam, visible to admins.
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
