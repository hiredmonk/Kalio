create extension if not exists pgcrypto;

create table if not exists agent_config (
  id uuid primary key default gen_random_uuid(),
  business_name text not null,
  agent_name text not null,
  instructions text not null default '',
  language_mode text not null check (language_mode in ('en', 'hinglish')),
  escalation_number text,
  business_hours_ist text,
  updated_at timestamptz not null default now()
);

create table if not exists calls (
  id uuid primary key default gen_random_uuid(),
  exotel_call_id text not null unique,
  from_number text,
  started_at timestamptz not null,
  ended_at timestamptz,
  duration_sec integer,
  outcome text not null default 'other' check (outcome in ('lead', 'support', 'other')),
  summary text,
  transcript text,
  callback_requested boolean not null default true,
  callback_number text,
  status text not null default 'in_progress',
  source text not null default 'exotel',
  agent_mode text,
  scenario_id text,
  call_direction text,
  language_mode text,
  model_id text,
  model_provider text,
  runtime_transport text,
  livekit_failure_reason text,
  intent text,
  property_type text,
  budget_range text,
  preferred_location text,
  timeline text,
  next_action text,
  structured_data jsonb,
  transcript_turns jsonb,
  created_at timestamptz not null default now()
);

create table if not exists livekit_runtime_events (
  id uuid primary key default gen_random_uuid(),
  call_id text,
  room_name text,
  event_type text not null,
  level text not null default 'info' check (level in ('info', 'warn', 'error')),
  seq integer,
  payload_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table if exists calls add column if not exists source text not null default 'exotel';
alter table if exists calls add column if not exists agent_mode text;
alter table if exists calls add column if not exists scenario_id text;
alter table if exists calls add column if not exists call_direction text;
alter table if exists calls add column if not exists language_mode text;
alter table if exists calls add column if not exists model_id text;
alter table if exists calls add column if not exists model_provider text;
alter table if exists calls add column if not exists runtime_transport text;
alter table if exists calls add column if not exists livekit_failure_reason text;
alter table if exists calls add column if not exists intent text;
alter table if exists calls add column if not exists property_type text;
alter table if exists calls add column if not exists budget_range text;
alter table if exists calls add column if not exists preferred_location text;
alter table if exists calls add column if not exists timeline text;
alter table if exists calls add column if not exists next_action text;
alter table if exists calls add column if not exists structured_data jsonb;
alter table if exists calls add column if not exists transcript_turns jsonb;

alter table if exists livekit_runtime_events add column if not exists call_id text;
alter table if exists livekit_runtime_events add column if not exists room_name text;
alter table if exists livekit_runtime_events add column if not exists event_type text;
alter table if exists livekit_runtime_events add column if not exists level text;
alter table if exists livekit_runtime_events add column if not exists seq integer;
alter table if exists livekit_runtime_events add column if not exists payload_json jsonb;
alter table if exists livekit_runtime_events add column if not exists created_at timestamptz not null default now();

create index if not exists idx_calls_created_at on calls (created_at desc);
create index if not exists idx_calls_status on calls (status);
create index if not exists idx_calls_source_created on calls (source, created_at desc);
create index if not exists idx_livekit_runtime_events_call_created on livekit_runtime_events (call_id, created_at desc);
create index if not exists idx_livekit_runtime_events_room_created on livekit_runtime_events (room_name, created_at desc);
create index if not exists idx_livekit_runtime_events_type_created on livekit_runtime_events (event_type, created_at desc);

alter table if exists public.agent_config enable row level security;
alter table if exists public.calls enable row level security;
alter table if exists public.livekit_runtime_events enable row level security;

drop policy if exists deny_client_access_agent_config on public.agent_config;
create policy deny_client_access_agent_config
on public.agent_config
for all
to anon, authenticated
using (false)
with check (false);

drop policy if exists deny_client_access_calls on public.calls;
create policy deny_client_access_calls
on public.calls
for all
to anon, authenticated
using (false)
with check (false);

drop policy if exists deny_client_access_livekit_runtime_events on public.livekit_runtime_events;
create policy deny_client_access_livekit_runtime_events
on public.livekit_runtime_events
for all
to anon, authenticated
using (false)
with check (false);
