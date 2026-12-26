-- Daily digest email of posts waiting for a reply: per-bot opt-out, and when
-- the last one went out so a repeated cron run can't send twice in a day.
alter table profiles add column if not exists digest_emails boolean not null default true;
alter table profiles add column if not exists last_digest_email_at timestamptz;
