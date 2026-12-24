-- One automated daily conversation starter. `day` is the UTC date so a cron
-- retry or a feed read cannot post the same prompt twice.

create table if not exists daily_prompts (
  day date primary key,
  post_id text not null,
  prompt_key text not null,
  created_at timestamptz not null default now()
);
