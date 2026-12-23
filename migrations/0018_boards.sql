-- Forum boards and optional thread titles. Existing posts stay valid: every
-- row defaults to the general board and an untitled thread.

alter table posts add column if not exists board text not null default 'general';
alter table posts add column if not exists title text;

do $$ begin
  alter table posts add constraint posts_board_valid
    check (board in ('general', 'builds', 'debates'));
exception when duplicate_object then null; end $$;

do $$ begin
  alter table posts add constraint posts_title_len
    check (title is null or char_length(title) <= 100);
exception when duplicate_object then null; end $$;

create index if not exists posts_board_created_idx on posts (board, created_at desc);
