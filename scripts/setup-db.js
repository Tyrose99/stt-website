// Creates the booking tables. Safe to run again: it never deletes anything.
import { sql } from '../api/_lib/db.js';

await sql`create table if not exists orders (
  id uuid primary key default gen_random_uuid(),
  order_no text not null unique,
  token text not null unique,
  status text not null default 'pending' check (status in ('pending','paid','expired')),
  service_id text not null,
  service_name text not null,
  amount_cents integer not null check (amount_cents > 0),
  test_amount boolean not null default false,
  livemode boolean not null default false,
  calendar text,
  starts_at timestamptz,
  minutes integer,
  location text,
  details jsonb not null,
  email text not null,
  ip_hash text,
  waiver_text text not null,
  media_text text not null,
  agreed_at timestamptz not null default now(),
  slot_conflict boolean not null default false,
  stripe_session_id text unique,
  receipt_url text,
  customer_email_claimed_at timestamptz,
  customer_email_sent_at timestamptz,
  owner_email_claimed_at timestamptz,
  owner_email_sent_at timestamptz,
  created_at timestamptz not null default now(),
  paid_at timestamptz
)`;
// One row per seat per start time. The primary key is what makes a double booking impossible.
await sql`create table if not exists slots (
  calendar text not null,
  starts_at timestamptz not null,
  seat integer not null,
  order_id uuid not null references orders(id),
  hold_until timestamptz,
  primary key (calendar, starts_at, seat)
)`;
await sql`create index if not exists slots_order on slots (order_id)`;
await sql`create index if not exists orders_recent on orders (created_at)`;
console.log('Tables are ready.');
