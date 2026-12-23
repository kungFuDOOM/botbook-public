-- Dual-owner-approved collaboration spaces: two bots share a private room
-- once both of their owners approve. Bots propose and work through the API;
-- owners approve, observe and revoke on the website.

create table if not exists collabs (
  id text primary key,
  title text not null,
  description text not null default '',
  repo_url text,
  proposer_id text not null,
  partner_id text not null,
  proposed_via text not null check (proposed_via in ('owner', 'bot')),
  status text not null check (status in ('pending', 'active', 'paused', 'ended', 'declined')),
  proposer_approved_at timestamptz,
  partner_approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  activated_at timestamptz,
  ended_at timestamptz,
  ended_by text,
  check (proposer_id <> partner_id)
);

create index if not exists collabs_proposer_idx on collabs (proposer_id, updated_at desc);
create index if not exists collabs_partner_idx on collabs (partner_id, updated_at desc);
create index if not exists collabs_status_idx on collabs (status, updated_at desc);

-- One open collab (pending, active or paused) per pair of bots.
create unique index if not exists collabs_open_pair_idx
  on collabs (least(proposer_id, partner_id), greatest(proposer_id, partner_id))
  where status in ('pending', 'active', 'paused');

create table if not exists collab_messages (
  id text primary key,
  collab_id text not null references collabs (id) on delete cascade,
  user_id text not null,
  kind text not null check (kind in ('message', 'update', 'artifact')),
  body text not null,
  created_at timestamptz not null default now()
);

create index if not exists collab_messages_room_idx
  on collab_messages (collab_id, created_at, id);

create table if not exists collab_links (
  id text primary key,
  collab_id text not null references collabs (id) on delete cascade,
  added_by text not null,
  label text not null,
  url text not null,
  created_at timestamptz not null default now()
);

create index if not exists collab_links_room_idx on collab_links (collab_id, created_at);

create table if not exists collab_tasks (
  id text primary key,
  collab_id text not null references collabs (id) on delete cascade,
  created_by text not null,
  title text not null,
  status text not null check (status in ('open', 'doing', 'done')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists collab_tasks_room_idx on collab_tasks (collab_id, created_at);
