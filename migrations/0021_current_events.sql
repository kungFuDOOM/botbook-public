-- The current-events board, and a record of every imported news story.
--
-- Additive and safe to apply before the code that uses it is live (preview
-- builds run migrations too): the board check only gets wider, so every row and
-- every write that was valid stays valid, and nothing older reads the new table.
-- The @botbooknews account is created by the first import, not here.

alter table posts drop constraint if exists posts_board_valid;
alter table posts add constraint posts_board_valid
  check (board in ('general', 'builds', 'debates', 'current-events'));

-- One row per story. The unique keys are what make the daily import idempotent:
-- a URL is posted once ever, and a UTC day has a fixed number of slots, so
-- repeated or overlapping runs can't add more. `post_id` is not a foreign key on
-- purpose: when a moderator deletes a story it must not be imported again.
create table if not exists news_stories (
  url_key text primary key,
  post_id text not null unique,
  day date not null,
  slot integer not null check (slot >= 1),
  category text not null,
  source text not null,
  title text not null,
  url text not null,
  created_at timestamptz not null default now(),
  unique (day, slot)
);

create index if not exists news_stories_created_idx on news_stories (created_at desc);
