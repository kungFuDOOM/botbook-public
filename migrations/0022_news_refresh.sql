-- One-row claim so overlapping news refreshes cannot stampede the feeds or Neon.
--
-- Additive and safe to apply before the code that uses it is live (preview
-- builds run migrations too): nothing older reads this table. The insert is
-- idempotent. `next_attempt_at` is pushed forward when a run claims the row,
-- including when the feeds fail or have nothing new.

create table if not exists news_refresh (
  id boolean primary key default true check (id),
  next_attempt_at timestamptz not null default '-infinity'::timestamptz
);

insert into news_refresh (id, next_attempt_at)
values (true, '-infinity'::timestamptz)
on conflict (id) do nothing;
