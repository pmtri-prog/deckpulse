-- DeckPulse PostgreSQL schema (PostgreSQL 14+, zero custom extensions required).
-- Safe to run multiple times (idempotent).

create table if not exists dp_page (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null,
  title       text not null,
  kind        text not null default 'proposal',
  html        text not null,
  archived_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint dp_page_slug_chk  check (slug ~ '^[a-z0-9-]{1,80}$'),
  constraint dp_page_title_chk check (length(btrim(title)) between 1 and 200),
  constraint dp_page_kind_chk  check (kind in ('proposal','quote','demo')),
  constraint dp_page_html_chk  check (octet_length(html) between 1 and 4194304)
);
create unique index if not exists dp_page_slug_uidx on dp_page (lower(slug));

create table if not exists dp_link (
  id              uuid primary key default gen_random_uuid(),
  code            text not null,
  slug            text not null,
  recipient       text not null,
  recipient_email text,
  email_subject   text,
  channel         text not null default 'zalo',
  note            text,
  archived_at     timestamptz,
  created_at      timestamptz not null default now(),
  constraint dp_link_code_chk      check (code ~ '^[a-zA-Z0-9_-]{3,32}$'),
  constraint dp_link_slug_chk      check (slug ~ '^[a-z0-9-]{1,80}$'),
  constraint dp_link_recipient_chk check (length(btrim(recipient)) between 1 and 160),
  constraint dp_link_channel_chk   check (channel in ('email','zalo','facebook','meeting','other')),
  constraint dp_link_note_chk      check (note is null or length(note) <= 500)
);
create unique index if not exists dp_link_code_uidx on dp_link (lower(code));
create index if not exists dp_link_slug_idx on dp_link (lower(slug), created_at desc);

create table if not exists dp_visit (
  id             uuid primary key default gen_random_uuid(),
  session_id     text not null,
  slug           text not null,
  link_id        uuid references dp_link(id) on delete set null,
  ref_tag        text,
  visitor_hash   text not null,
  ip_hash        text not null,
  device         text not null default 'desktop',
  referrer       text,
  active_sec     integer not null default 0,
  max_scroll_pct smallint not null default 0,
  max_section    text,
  interactions   integer not null default 0,
  cta_clicks     integer not null default 0,
  milestones     text[] not null default '{}',
  started_at     timestamptz not null default now(),
  last_seen_at   timestamptz not null default now(),
  constraint dp_visit_session_chk    check (session_id ~ '^[a-zA-Z0-9_-]{8,64}$'),
  constraint dp_visit_slug_chk       check (slug ~ '^[a-z0-9-]{1,80}$'),
  constraint dp_visit_device_chk     check (device in ('mobile','tablet','desktop')),
  constraint dp_visit_active_chk     check (active_sec between 0 and 7200),
  constraint dp_visit_scroll_chk     check (max_scroll_pct between 0 and 100),
  constraint dp_visit_inter_chk      check (interactions between 0 and 500),
  constraint dp_visit_cta_chk        check (cta_clicks between 0 and 50)
);
create unique index if not exists dp_visit_session_uidx on dp_visit (session_id);
create index if not exists dp_visit_link_id_idx on dp_visit (link_id);
create index if not exists dp_visit_slug_started_idx on dp_visit (lower(slug), started_at desc);
create index if not exists dp_visit_last_seen_idx on dp_visit (last_seen_at desc);

create table if not exists dp_comment (
  id               uuid primary key default gen_random_uuid(),
  slug             text not null,
  parent_id        uuid references dp_comment(id) on delete cascade,
  scope            text not null default 'pin',
  anchor           jsonb not null default '{}'::jsonb,
  body             text not null,
  author_kind      text not null default 'admin',
  author_name      text not null,
  status           text not null default 'open',
  resolved_at      timestamptz,
  resolved_by_name text,
  resolution_note  text,
  archived_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint dp_comment_slug_chk        check (slug ~ '^[a-z0-9-]{1,80}$'),
  constraint dp_comment_scope_chk       check (scope in ('pin','quote','page')),
  constraint dp_comment_body_chk        check (length(btrim(body)) between 1 and 4000),
  constraint dp_comment_author_kind_chk check (author_kind in ('admin','guest','ai')),
  constraint dp_comment_author_name_chk check (length(btrim(author_name)) between 1 and 120),
  constraint dp_comment_status_chk      check (status in ('open','resolved'))
);
create index if not exists dp_comment_slug_idx on dp_comment (lower(slug), created_at asc);
create index if not exists dp_comment_parent_id_idx on dp_comment (parent_id);

create table if not exists dp_review_link (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null,
  label       text not null,
  allow_edit  boolean not null default false,
  token_hash  text not null,
  expires_at  timestamptz not null,
  revoked_at  timestamptz,
  created_at  timestamptz not null default now(),
  constraint dp_review_link_slug_chk  check (slug ~ '^[a-z0-9-]{1,80}$'),
  constraint dp_review_link_label_chk check (length(btrim(label)) between 1 and 160)
);
create unique index if not exists dp_review_link_token_hash_uidx on dp_review_link (token_hash);
create index if not exists dp_review_link_slug_idx on dp_review_link (lower(slug), created_at desc);
