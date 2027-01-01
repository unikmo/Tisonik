-- Tisonik baseline for self-hosted PostgreSQL 16.
-- Idempotent: safe to apply more than once. Plain PostgreSQL 16 roles only,
-- no hosted auth schema, no RLS. The Node API is the only database client
-- and enforces tenant access.

do $$ begin
  create type public.member_role as enum (
    'tisonik_admin', 'operator_admin', 'operator_analyst', 'operator_viewer', 'front_desk'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.sailing_status as enum ('planned', 'active', 'complete', 'cancelled');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.metric_key as enum (
    'eligible_guests', 'activated_guests', 'positive_action_guests',
    'passenger_vibes', 'unique_vibe_recipients', 'top_five_qualifiers',
    'crew_recognitions', 'recognizing_guests', 'recognized_crew',
    'event_feedback_responses', 'event_rating_1', 'event_rating_2',
    'event_rating_3', 'event_rating_4', 'event_rating_5',
    'service_issues', 'issues_acknowledged', 'issues_resolved',
    'commerce_handoffs', 'commerce_confirmed', 'commerce_cancelled',
    'commerce_refunded', 'attributed_net_value', 'social_shares'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.dimension_type as enum (
    'overall', 'department', 'prepared_reason', 'prepared_response', 'product_category', 'event_type'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.connector_status as enum ('pending', 'healthy', 'degraded', 'disabled');
exception when duplicate_object then null;
end $$;

create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  email text unique not null,
  password_hash text not null,
  display_name text,
  email_verified_at timestamptz,
  verification_token_hash text,
  verification_code_hash text,
  verification_expires_at timestamptz,
  created_at timestamptz not null default now(),
  constraint users_email_check check (
    email = lower(email)
    and char_length(email) between 5 and 254
    and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
  ),
  constraint users_password_hash_check check (char_length(password_hash) between 20 and 300)
);

create table if not exists public.portal_sessions (
  token_hash text primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint portal_sessions_token_hash_check check (token_hash ~ '^[0-9a-f]{64}$')
);

create table if not exists public.tenants (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  name text not null check (char_length(name) between 2 and 120),
  minimum_reporting_group integer not null default 20 check (minimum_reporting_group >= 20),
  data_region text not null default 'eu',
  created_at timestamptz not null default now()
);

create table if not exists public.memberships (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  role public.member_role not null,
  created_at timestamptz not null default now(),
  primary key (tenant_id, user_id)
);

create table if not exists public.ships (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  operator_ship_ref text not null check (char_length(operator_ship_ref) between 1 and 100),
  display_name text not null check (char_length(display_name) between 1 and 120),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (tenant_id, operator_ship_ref)
);

create table if not exists public.sailings (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  ship_id uuid not null references public.ships(id) on delete restrict,
  operator_sailing_ref text not null check (char_length(operator_sailing_ref) between 1 and 100),
  departure_date date not null,
  arrival_date date not null check (arrival_date >= departure_date),
  operating_timezone text not null default 'UTC',
  status public.sailing_status not null default 'planned',
  created_at timestamptz not null default now(),
  unique (tenant_id, operator_sailing_ref)
);

create table if not exists public.aggregate_reports (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  sailing_id uuid references public.sailings(id) on delete restrict,
  external_report_id text not null check (char_length(external_report_id) between 8 and 120),
  period_start date not null,
  period_end date not null check (period_end >= period_start),
  generated_at timestamptz not null,
  minimum_group_applied integer not null check (minimum_group_applied >= 20),
  privacy_gateway_version text not null check (char_length(privacy_gateway_version) between 1 and 40),
  schema_version integer not null default 1 check (schema_version = 1),
  received_at timestamptz not null default now(),
  unique (tenant_id, external_report_id)
);

create table if not exists public.aggregate_metrics (
  id bigint generated always as identity primary key,
  report_id uuid not null references public.aggregate_reports(id) on delete cascade,
  metric public.metric_key not null,
  dimension public.dimension_type not null default 'overall',
  dimension_value text not null default 'all' check (char_length(dimension_value) between 1 and 100),
  count_value bigint check (count_value is null or count_value >= 0),
  numeric_value numeric(16,2) check (numeric_value is null or numeric_value >= 0),
  currency char(3) check (currency is null or currency ~ '^[A-Z]{3}$'),
  check ((count_value is not null)::integer + (numeric_value is not null)::integer = 1),
  check ((metric = 'attributed_net_value') = (numeric_value is not null)),
  unique (report_id, metric, dimension, dimension_value)
);

create table if not exists public.service_health (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  sailing_id uuid references public.sailings(id) on delete set null,
  period_start timestamptz not null,
  period_end timestamptz not null check (period_end > period_start),
  deployed_version text not null check (char_length(deployed_version) between 1 and 64),
  uptime_basis_points integer check (uptime_basis_points between 0 and 10000),
  p95_latency_bucket_ms integer check (p95_latency_bucket_ms >= 0),
  sync_success_count bigint not null default 0 check (sync_success_count >= 0),
  sync_failure_count bigint not null default 0 check (sync_failure_count >= 0),
  error_count bigint not null default 0 check (error_count >= 0),
  received_at timestamptz not null default now(),
  unique (tenant_id, sailing_id, period_start, period_end)
);

create table if not exists public.connector_installations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  key_id text not null unique check (key_id ~ '^rg_[a-zA-Z0-9_-]{12,80}$'),
  secret_digest text not null check (char_length(secret_digest) = 64),
  status public.connector_status not null default 'pending',
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  rotated_at timestamptz
);

create table if not exists public.pilot_requests (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  work_email text not null check (char_length(work_email) between 5 and 254),
  company text not null check (char_length(company) between 2 and 160),
  role_title text check (role_title is null or char_length(role_title) <= 120),
  message text not null check (char_length(message) between 10 and 4000),
  consented_at timestamptz not null,
  source_path text not null default '/pilot/',
  status text not null default 'new' check (status in ('new', 'contacted', 'qualified', 'closed')),
  created_at timestamptz not null default now()
);

create table if not exists public.audit_events (
  id bigint generated always as identity primary key,
  tenant_id uuid references public.tenants(id) on delete set null,
  actor_user_id uuid references public.users(id) on delete set null,
  action text not null check (char_length(action) between 3 and 100),
  entity_type text not null check (char_length(entity_type) between 2 and 80),
  entity_id text,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now()
);

create table if not exists public.tenant_product_configuration (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  product_name text not null default 'CruiseConnect' check (char_length(product_name) between 2 and 80),
  brand_primary char(7) not null default '#173f47' check (brand_primary ~ '^#[0-9A-Fa-f]{6}$'),
  enabled_features text[] not null default array['interests','meetups','vibes','vconnect','crew-recognition','event-feedback','notifications','commerce'],
  anonymous_vibe_delay_minutes integer not null default 60 check (anonymous_vibe_delay_minutes between 0 and 1440),
  maximum_feedback_questions integer not null default 3 check (maximum_feedback_questions between 1 and 5),
  minimum_reporting_group integer not null default 20 check (minimum_reporting_group >= 20),
  maximum_vibes_per_sailing_day integer not null default 5 check (maximum_vibes_per_sailing_day between 1 and 5),
  maximum_vconnect_requests_per_sailing_day integer not null default 1 check (maximum_vconnect_requests_per_sailing_day = 1),
  vconnect_request_options text[] not null default array['coffee-in-atrium','join-trivia','before-show'],
  vconnect_venue_options text[] not null default array['atrium-cafe','trivia-lounge','theatre-entrance','promenade'],
  vconnect_time_options text[] not null default array['today-afternoon','today-evening','tomorrow-morning','tomorrow-afternoon'],
  vibe_retention_days integer not null default 14 check (vibe_retention_days between 1 and 30),
  vconnect_retention_days integer not null default 30 check (vconnect_retention_days between 1 and 90),
  release_channel text not null default 'stable' check (release_channel in ('stable', 'pilot', 'paused')),
  updated_at timestamptz not null default now(),
  constraint tenant_product_configuration_enabled_features_check check (
    enabled_features <@ array['interests','meetups','vibes','vconnect','crew-recognition','event-feedback','notifications','commerce']
  ),
  constraint vconnect_request_options_safe check (
    cardinality(vconnect_request_options) between 1 and 30
    and array_to_string(vconnect_request_options, ',') !~* '(cabin|stateroom|room-number|dating|hookup|private-room)'
  ),
  constraint vconnect_venue_options_safe check (
    cardinality(vconnect_venue_options) between 1 and 30
    and array_to_string(vconnect_venue_options, ',') !~* '(cabin|stateroom|room-number|dating|hookup|private-room)'
  ),
  constraint vconnect_time_options_safe check (cardinality(vconnect_time_options) between 1 and 30)
);

create table if not exists public.pilot_request_notifications (
  pilot_request_id uuid primary key references public.pilot_requests(id) on delete cascade,
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed')),
  attempts integer not null default 0 check (attempts between 0 and 20),
  next_attempt_at timestamptz not null default now(),
  last_error_hash text check (last_error_hash is null or char_length(last_error_hash) = 64),
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create table if not exists public.hotel_stay_settings (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  hotel_name text check (hotel_name is null or char_length(hotel_name) between 2 and 120),
  venue_type text not null default 'hotel' check (venue_type in ('hotel', 'ship')),
  unikmo_hotel_id text unique check (unikmo_hotel_id is null or unikmo_hotel_id ~ '^[A-Za-z0-9_-]{2,64}$'),
  reception_email text check (reception_email is null or char_length(reception_email) between 5 and 254),
  manager_email text check (manager_email is null or char_length(manager_email) between 5 and 254),
  default_window_days integer not null default 14 check (default_window_days between 0 and 60),
  discover_items jsonb not null default '[]'::jsonb check (jsonb_typeof(discover_items) = 'array'),
  crew_items jsonb not null default '[]'::jsonb check (jsonb_typeof(crew_items) = 'array'),
  activity_items jsonb not null default '[]'::jsonb check (jsonb_typeof(activity_items) = 'array'),
  welcome_video_url text check (welcome_video_url is null or char_length(welcome_video_url) <= 300),
  welcome_from_name text check (welcome_from_name is null or char_length(welcome_from_name) <= 80),
  welcome_from_role text check (welcome_from_role is null or char_length(welcome_from_role) <= 60),
  welcome_note text check (welcome_note is null or char_length(welcome_note) <= 300),
  created_at timestamptz not null default now()
);

create table if not exists public.hotel_stays (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  booking_ref text not null check (char_length(booking_ref) between 1 and 80),
  code_digest text check (code_digest is null or char_length(code_digest) = 64),
  room text check (room is null or char_length(room) <= 20),
  guest_label text check (guest_label is null or char_length(guest_label) <= 60),
  valid_from date not null,
  valid_to date not null,
  window_days integer not null default 14 check (window_days between 0 and 60),
  status text not null default 'active' check (status in ('active', 'voided')),
  app_sessions integer not null default 0 check (app_sessions >= 0),
  card_sessions integer not null default 0 check (card_sessions >= 0),
  created_at timestamptz not null default now(),
  check (valid_to >= valid_from),
  unique (tenant_id, booking_ref)
);

create table if not exists public.hotel_stay_submissions (
  id uuid primary key default gen_random_uuid(),
  stay_id uuid not null references public.hotel_stays(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  kind text not null check (kind in ('thank_you', 'private', 'feedback', 'rating', 'report')),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  status text not null default 'new' check (status in ('new', 'seen', 'resolved')),
  recheck text check (recheck is null or recheck in ('fixed', 'not_fixed')),
  rechecked_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.hotel_stay_rate_limits (
  bucket text not null check (char_length(bucket) between 1 and 120),
  window_start timestamptz not null,
  hits integer not null default 0 check (hits >= 0),
  primary key (bucket, window_start)
);

create table if not exists public.stay_profiles (
  id uuid primary key default gen_random_uuid(),
  stay_id uuid not null unique references public.hotel_stays(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 24),
  avatar text not null check (char_length(avatar) between 1 and 20),
  interests text[] not null default '{}' check (cardinality(interests) <= 10),
  adult_confirmed boolean not null default false,
  discoverable boolean not null default false,
  expires_on date not null,
  nearby_on boolean not null default false,
  proximity_token text check (proximity_token is null or char_length(proximity_token) between 8 and 64),
  nearby_tokens text[] not null default '{}' check (cardinality(nearby_tokens) <= 200),
  nearby_at timestamptz,
  share_plans boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.stay_affirmations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  from_profile uuid not null references public.stay_profiles(id) on delete cascade,
  to_profile uuid not null references public.stay_profiles(id) on delete cascade,
  label text not null check (char_length(label) between 1 and 30),
  service_date date not null,
  status text not null default 'sent' check (status in ('sent', 'acknowledged', 'ignored')),
  created_at timestamptz not null default now(),
  check (from_profile <> to_profile),
  unique (from_profile, to_profile, service_date)
);

create table if not exists public.stay_meetups (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  affirmation_id uuid not null references public.stay_affirmations(id) on delete cascade,
  proposed_by uuid not null references public.stay_profiles(id) on delete cascade,
  place text not null check (char_length(place) between 1 and 30),
  status text not null default 'proposed' check (status in ('proposed', 'accepted', 'declined')),
  created_at timestamptz not null default now()
);

create table if not exists public.stay_blocks (
  blocker_profile uuid not null references public.stay_profiles(id) on delete cascade,
  blocked_profile uuid not null references public.stay_profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_profile, blocked_profile)
);

create table if not exists public.crew_recognitions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  stay_id uuid not null references public.hotel_stays(id) on delete cascade,
  crew_id text not null check (char_length(crew_id) between 1 and 40),
  reasons text[] not null check (cardinality(reasons) between 1 and 2),
  service_date date not null,
  created_at timestamptz not null default now(),
  unique (stay_id, crew_id, service_date)
);

create table if not exists public.stay_pulses (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  stay_id uuid not null references public.hotel_stays(id) on delete cascade,
  department text not null check (char_length(department) between 1 and 30),
  score smallint not null check (score between 1 and 10),
  service_date date not null,
  created_at timestamptz not null default now(),
  unique (stay_id, department, service_date)
);

create table if not exists public.stay_activity_joins (
  stay_id uuid not null references public.hotel_stays(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  activity_id text not null check (char_length(activity_id) between 1 and 40),
  service_date date not null,
  created_at timestamptz not null default now(),
  primary key (stay_id, activity_id, service_date)
);

create table if not exists public.stay_offer_rsvps (
  stay_id uuid not null references public.hotel_stays(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  offer_id text not null check (char_length(offer_id) between 1 and 40),
  created_at timestamptz not null default now(),
  primary key (stay_id, offer_id)
);

create table if not exists public.stay_live_ratings (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  opened_at timestamptz not null default now(),
  closes_at timestamptz not null,
  check (closes_at > opened_at)
);

create table if not exists public.stay_live_answers (
  live_id uuid not null references public.stay_live_ratings(id) on delete cascade,
  stay_id uuid not null references public.hotel_stays(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  score smallint not null check (score between 1 and 10),
  created_at timestamptz not null default now(),
  primary key (live_id, stay_id)
);

create unique index if not exists aggregate_reports_period_unique
  on public.aggregate_reports (tenant_id, coalesce(sailing_id, '00000000-0000-0000-0000-000000000000'::uuid), period_start, period_end);
create unique index if not exists hotel_stay_one_rating_idx on public.hotel_stay_submissions (stay_id) where kind = 'rating';
create unique index if not exists hotel_stays_code_idx on public.hotel_stays (tenant_id, code_digest) where code_digest is not null;
create unique index if not exists stay_meetups_one_open_idx on public.stay_meetups (affirmation_id) where status = 'proposed';
create unique index if not exists stay_profiles_token_idx on public.stay_profiles (tenant_id, proximity_token) where proximity_token is not null;

create index if not exists portal_sessions_user_idx on public.portal_sessions (user_id);
create index if not exists portal_sessions_expires_idx on public.portal_sessions (expires_at);
create index if not exists memberships_user_idx on public.memberships (user_id);
create index if not exists ships_tenant_idx on public.ships (tenant_id);
create index if not exists sailings_ship_idx on public.sailings (ship_id);
create index if not exists sailings_tenant_dates_idx on public.sailings (tenant_id, departure_date desc);
create index if not exists aggregate_reports_sailing_idx on public.aggregate_reports (sailing_id);
create index if not exists aggregate_reports_tenant_period_idx on public.aggregate_reports (tenant_id, period_end desc);
create index if not exists aggregate_metrics_report_idx on public.aggregate_metrics (report_id);
create index if not exists service_health_sailing_idx on public.service_health (sailing_id);
create index if not exists service_health_tenant_period_idx on public.service_health (tenant_id, period_end desc);
create index if not exists pilot_requests_created_idx on public.pilot_requests (created_at desc);
create index if not exists pilot_request_notifications_delivery_idx on public.pilot_request_notifications (status, next_attempt_at);
create index if not exists audit_events_actor_idx on public.audit_events (actor_user_id);
create index if not exists audit_events_tenant_created_idx on public.audit_events (tenant_id, created_at desc);
create index if not exists hotel_stays_tenant_dates_idx on public.hotel_stays (tenant_id, valid_to desc);
create index if not exists hotel_stay_submissions_tenant_idx on public.hotel_stay_submissions (tenant_id, created_at desc);
create index if not exists hotel_stay_submissions_stay_idx on public.hotel_stay_submissions (stay_id, kind);
create index if not exists stay_profiles_tenant_idx on public.stay_profiles (tenant_id) where discoverable;
create index if not exists stay_affirmations_to_idx on public.stay_affirmations (to_profile, created_at desc);
create index if not exists stay_affirmations_from_idx on public.stay_affirmations (from_profile, created_at desc);
create index if not exists stay_meetups_proposed_by_idx on public.stay_meetups (proposed_by);
create index if not exists stay_blocks_blocked_idx on public.stay_blocks (blocked_profile);
create index if not exists crew_recognitions_tenant_idx on public.crew_recognitions (tenant_id, service_date desc);
create index if not exists stay_pulses_tenant_idx on public.stay_pulses (tenant_id, service_date desc);
create index if not exists stay_activity_joins_lookup_idx on public.stay_activity_joins (tenant_id, activity_id, service_date);
create index if not exists stay_offer_rsvps_offer_idx on public.stay_offer_rsvps (tenant_id, offer_id);
create index if not exists stay_live_ratings_open_idx on public.stay_live_ratings (tenant_id, closes_at desc);
create index if not exists stay_live_answers_stay_idx on public.stay_live_answers (stay_id);

insert into public.tenants (slug, name, minimum_reporting_group, data_region)
values ('tisonik', 'Tisonik', 20, 'eu')
on conflict (slug) do update set
  name = excluded.name,
  minimum_reporting_group = excluded.minimum_reporting_group,
  data_region = excluded.data_region;

insert into public.tenant_product_configuration (tenant_id)
select id from public.tenants where slug = 'tisonik'
on conflict (tenant_id) do nothing;

-- Counts one hit. Returns true while the bucket is still within its limit.
create or replace function public.stay_rate_limit_hit(p_bucket text, p_window_seconds integer, p_limit integer)
returns boolean
language plpgsql
set search_path = public
as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  h integer;
begin
  insert into public.hotel_stay_rate_limits (bucket, window_start, hits)
  values (p_bucket, w, 1)
  on conflict (bucket, window_start) do update
    set hits = public.hotel_stay_rate_limits.hits + 1
  returning hits into h;
  return h <= p_limit;
end $$;

-- Reads without counting. Returns true once the bucket has reached its limit.
create or replace function public.stay_rate_limit_blocked(p_bucket text, p_window_seconds integer, p_limit integer)
returns boolean
language sql
stable
set search_path = public
as $$
  select coalesce((
    select hits from public.hotel_stay_rate_limits
    where bucket = p_bucket
      and window_start = to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds)
  ), 0) >= p_limit
$$;

-- Deletes stays whose after-checkout window closed retention_days ago, and old rate-limit windows.
create or replace function public.purge_expired_hotel_stays(retention_days integer default 90)
returns integer
language plpgsql
set search_path = public
as $$
declare
  removed integer;
begin
  delete from public.hotel_stays
  where valid_to + window_days + retention_days < current_date;
  get diagnostics removed = row_count;
  delete from public.hotel_stay_rate_limits where window_start < now() - interval '2 days';
  return removed;
end $$;

revoke all on function public.stay_rate_limit_hit(text, integer, integer) from public;
revoke all on function public.stay_rate_limit_blocked(text, integer, integer) from public;
revoke all on function public.purge_expired_hotel_stays(integer) from public;
grant execute on function public.stay_rate_limit_hit(text, integer, integer) to current_user;
grant execute on function public.stay_rate_limit_blocked(text, integer, integer) to current_user;
grant execute on function public.purge_expired_hotel_stays(integer) to current_user;

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'users' and column_name = 'email_verified_at'
  ) then
    alter table public.users add column display_name text;
    alter table public.users add column email_verified_at timestamptz;
    alter table public.users add column verification_token_hash text;
    alter table public.users add column verification_code_hash text;
    alter table public.users add column verification_expires_at timestamptz;
    update public.users set email_verified_at = created_at where email_verified_at is null;
  end if;
end $$;

alter table public.users add column if not exists display_name text;
alter table public.users add column if not exists email_verified_at timestamptz;
alter table public.users add column if not exists verification_token_hash text;
alter table public.users add column if not exists verification_code_hash text;
alter table public.users add column if not exists verification_expires_at timestamptz;

comment on table public.users is 'Portal staff accounts. Passwords are scrypt hashes. The browser never queries this table. Accounts stay inactive until email_verified_at is set.';
comment on table public.portal_sessions is 'Hashed portal session tokens. The cookie value is never stored.';
comment on table public.hotel_stays is 'Per-stay hotel or ship data. Card codes are stored only as a keyed hash.';
comment on table public.aggregate_reports is 'Privacy-gateway output only. Reporting groups below 20 are rejected.';
