import 'server-only';

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postgres, { type Sql } from 'postgres';

import { getDatabaseUrl } from './env';

const globalForDb = globalThis as unknown as {
  __dpSql?: Sql;
  __dpSchemaReady?: Promise<void>;
};

export function getSql(): Sql {
  if (!globalForDb.__dpSql) {
    const url = getDatabaseUrl();
    const isLocal = /localhost|127\.0\.0\.1|@db:/i.test(url);
    globalForDb.__dpSql = postgres(url, {
      max: 10,
      idle_timeout: 20,
      connect_timeout: 15,
      prepare: false,
      ssl: isLocal ? undefined : 'require',
    });
  }
  return globalForDb.__dpSql;
}

const FALLBACK_SCHEMA_SQL = `
create table if not exists dp_page (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null,
  title       text not null,
  kind        text not null default 'proposal',
  html        text not null,
  archived_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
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
  created_at      timestamptz not null default now()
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
  last_seen_at   timestamptz not null default now()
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
  updated_at       timestamptz not null default now()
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
  created_at  timestamptz not null default now()
);
create unique index if not exists dp_review_link_token_hash_uidx on dp_review_link (token_hash);
create index if not exists dp_review_link_slug_idx on dp_review_link (lower(slug), created_at desc);
`;

export async function db(): Promise<Sql> {
  const sql = getSql();
  if (!globalForDb.__dpSchemaReady) {
    globalForDb.__dpSchemaReady = (async () => {
      let ddl = FALLBACK_SCHEMA_SQL;
      try {
        ddl = readFileSync(join(process.cwd(), 'db', 'schema.sql'), 'utf8');
      } catch {
        // Fallback embedded DDL keeps zero-config Vercel/serverless boots working.
      }
      await sql.unsafe(ddl);
    })().catch((err) => {
      globalForDb.__dpSchemaReady = undefined;
      throw err;
    });
  }
  await globalForDb.__dpSchemaReady;
  return sql;
}
