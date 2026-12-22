-- ============================================================
-- Secret Santa: Words Edition — initial schema
-- Runs on PostgreSQL 15+ (embedded PGlite or external Postgres/Supabase)
-- ============================================================

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'app_authenticated') then
    create role app_authenticated nologin;
  end if;
end $$;

grant usage on schema public to app_authenticated;

-- ---------- helpers ----------
create or replace function app_uid() returns uuid
language sql stable as $$
  select nullif(current_setting('app.user_id', true), '')::uuid
$$;

-- ---------- USERS / SESSIONS ----------
create table users (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  email_normalized text not null unique,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  password_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  last_seen_at timestamptz not null default now(),
  user_agent text
);
create index sessions_user_idx on sessions(user_id);
create index sessions_expires_idx on sessions(expires_at);

-- ---------- EVENTS ----------
create table events (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 2000),
  welcome_message text not null default '' check (char_length(welcome_message) <= 2000),
  organiser_id uuid not null references users(id) on delete restrict,
  registration_open_at timestamptz not null,
  registration_close_at timestamptz not null,
  submission_deadline timestamptz not null,
  delivery_at timestamptz not null,
  timezone text not null,
  status text not null default 'DRAFT'
    check (status in ('DRAFT','REGISTRATION_OPEN','REGISTRATION_CLOSED','ASSIGNED','MESSAGE_SUBMISSION','READY_FOR_DELIVERY','DELIVERED','COMPLETED','CANCELLED')),
  identity_reveal_enabled boolean not null default false,
  min_participants integer not null default 3 check (min_participants >= 3 and min_participants <= 200),
  max_message_length integer not null default 4000 check (max_message_length between 200 and 10000),
  assignments_generated_at timestamptz,
  assignments_locked_at timestamptz,
  released_at timestamptz,
  delivered_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint events_registration_order check (registration_open_at < registration_close_at),
  constraint events_deadline_order check (registration_close_at <= submission_deadline),
  constraint events_delivery_order check (submission_deadline <= delivery_at),
  constraint events_cancel_consistency check ((status = 'CANCELLED') = (cancelled_at is not null)),
  constraint events_assigned_consistency check (assignments_generated_at is null or status not in ('DRAFT','REGISTRATION_OPEN','REGISTRATION_CLOSED')),
  constraint events_close_after_assignment check (assignments_generated_at is null or status <> 'REGISTRATION_CLOSED')
);
create index events_organiser_idx on events(organiser_id);
create index events_status_delivery_idx on events(status, delivery_at);

-- ---------- PARTICIPANTS ----------
create table participants (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  user_id uuid references users(id) on delete set null,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  email text not null,
  email_normalized text not null,
  status text not null default 'INVITED' check (status in ('INVITED','REGISTERED','WITHDRAWN')),
  invitation_id uuid,
  registered_at timestamptz,
  withdrawn_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint participants_event_user_unique unique (event_id, user_id),
  constraint participants_registered_needs_user check (status <> 'REGISTERED' or user_id is not null),
  constraint participants_invited_no_user check (status <> 'INVITED' or user_id is null)
);
create unique index participants_event_email_unique on participants(event_id, email_normalized);
create index participants_user_idx on participants(user_id);
create index participants_event_status_idx on participants(event_id, status);

-- ---------- INVITATIONS ----------
create table invitations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  token text not null unique check (char_length(token) >= 20),
  invited_email text,
  invited_email_normalized text,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  uses integer not null default 0 check (uses >= 0)
);
create index invitations_event_idx on invitations(event_id);
create index invitations_event_email_idx on invitations(event_id, invited_email_normalized);

-- ---------- ASSIGNMENTS ----------
create table assignment_generations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  run_number integer not null check (run_number >= 1),
  kind text not null check (kind in ('INITIAL','RECOVERY')),
  algorithm text not null default 'fisher-yates-derangement',
  participant_count integer not null check (participant_count >= 0),
  status text not null check (status in ('SUCCESS','FAILED')),
  failure_reason text,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (event_id, run_number)
);

create table assignments (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  giver_id uuid not null references participants(id) on delete cascade,
  recipient_id uuid not null references participants(id) on delete cascade,
  generation_run_id uuid not null references assignment_generations(id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint assignments_no_self check (giver_id <> recipient_id),
  constraint assignments_giver_unique unique (event_id, giver_id),
  constraint assignments_recipient_unique unique (event_id, recipient_id),
  constraint assignments_event_id_unique unique (id, event_id)
);
create index assignments_event_idx on assignments(event_id);
create index assignments_recipient_idx on assignments(recipient_id);

-- ---------- MESSAGES ----------
create table messages (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  assignment_id uuid not null,
  content text not null default '' check (char_length(content) <= 10000),
  status text not null default 'DRAFT' check (status in ('DRAFT','SUBMITTED')),
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint messages_assignment_unique unique (assignment_id),
  constraint messages_assignment_fk foreign key (assignment_id, event_id) references assignments(id, event_id) on delete cascade,
  constraint messages_submit_consistency check ((status = 'SUBMITTED') = (submitted_at is not null)),
  constraint messages_submitted_not_empty check (status <> 'SUBMITTED' or char_length(btrim(content)) > 0)
);
create index messages_event_status_idx on messages(event_id, status);

-- ---------- DELIVERIES ----------
create table deliveries (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  recipient_participant_id uuid not null references participants(id) on delete cascade,
  message_id uuid not null unique references messages(id) on delete cascade,
  delivery_status text not null default 'PENDING' check (delivery_status in ('PENDING','DELIVERED')),
  delivered_at timestamptz,
  read_at timestamptz,
  email_status text not null default 'NOT_SENT' check (email_status in ('NOT_SENT','SENT','FAILED','SKIPPED')),
  email_sent_at timestamptz,
  email_error text,
  created_at timestamptz not null default now(),
  constraint deliveries_recipient_unique unique (event_id, recipient_participant_id),
  constraint deliveries_delivered_consistency check ((delivery_status = 'DELIVERED') = (delivered_at is not null)),
  constraint deliveries_read_requires_delivery check (read_at is null or delivery_status = 'DELIVERED')
);
create index deliveries_event_idx on deliveries(event_id);

-- ---------- NOTIFICATIONS / AUDIT ----------
create table notifications (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references events(id) on delete cascade,
  participant_id uuid references participants(id) on delete set null,
  kind text not null check (kind in ('REMINDER','LETTER_DELIVERED','INVITATION','PASSWORD_RESET')),
  recipient_email text not null,
  status text not null check (status in ('SENT','FAILED','SKIPPED')),
  provider text not null default 'resend',
  provider_message_id text,
  error text,
  created_at timestamptz not null default now()
);
create index notifications_event_idx on notifications(event_id);

create table audit_events (
  id bigserial primary key,
  event_id uuid references events(id) on delete cascade,
  actor_user_id uuid references users(id) on delete set null,
  action text not null,
  target_type text,
  target_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_events_event_idx on audit_events(event_id);

create table password_resets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

-- ============================================================
-- SECURITY DEFINER HELPERS (run as owner, bypass RLS)
-- ============================================================
create or replace function app_is_event_organiser(p_event uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from events e where e.id = p_event and e.organiser_id = app_uid())
$$;

create or replace function app_is_event_participant(p_event uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from participants p where p.event_id = p_event and p.user_id = app_uid() and p.status = 'REGISTERED')
$$;

create or replace function app_my_participant_id(p_event uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select p.id from participants p where p.event_id = p_event and p.user_id = app_uid() and p.status in ('REGISTERED')
$$;

create or replace function app_owns_assignment(p_assignment uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(
    select 1 from assignments a
    where a.id = p_assignment
      and a.giver_id = app_my_participant_id(a.event_id)
  )
$$;

-- ============================================================
-- ROW LEVEL SECURITY
-- ============================================================
alter table users enable row level security;
alter table sessions enable row level security;
alter table events enable row level security;
alter table participants enable row level security;
alter table invitations enable row level security;
alter table assignments enable row level security;
alter table messages enable row level security;
alter table deliveries enable row level security;
alter table notifications enable row level security;
alter table assignment_generations enable row level security;
alter table audit_events enable row level security;
alter table password_resets enable row level security;

-- users: only your own account row
create policy users_select_self on users for select to app_authenticated using (id = app_uid());
create policy users_update_self on users for update to app_authenticated using (id = app_uid()) with check (id = app_uid());

-- sessions: only your own session rows
create policy sessions_select_self on sessions for select to app_authenticated using (user_id = app_uid());

-- events: organiser sees/edits own events; participants see events they belong to
create policy events_select on events for select to app_authenticated
  using (organiser_id = app_uid() or app_is_event_participant(id));
create policy events_insert on events for insert to app_authenticated
  with check (organiser_id = app_uid());
create policy events_update on events for update to app_authenticated
  using (organiser_id = app_uid()) with check (organiser_id = app_uid());

-- participants: organiser manages participants of own events; participant sees own row
create policy participants_select on participants for select to app_authenticated
  using (user_id = app_uid() or app_is_event_organiser(event_id));
create policy participants_insert on participants for insert to app_authenticated
  with check (app_is_event_organiser(event_id));
create policy participants_update on participants for update to app_authenticated
  using (app_is_event_organiser(event_id)) with check (app_is_event_organiser(event_id));
create policy participants_delete on participants for delete to app_authenticated
  using (app_is_event_organiser(event_id));

-- invitations: organiser only
create policy invitations_select on invitations for select to app_authenticated
  using (app_is_event_organiser(event_id));
create policy invitations_insert on invitations for insert to app_authenticated
  with check (app_is_event_organiser(event_id));
create policy invitations_update on invitations for update to app_authenticated
  using (app_is_event_organiser(event_id)) with check (app_is_event_organiser(event_id));
create policy invitations_delete on invitations for delete to app_authenticated
  using (app_is_event_organiser(event_id));

-- assignments: a participant can only see the single assignment where they are the giver.
-- Nobody (app role) can insert/update/delete: generation happens only via SECURITY DEFINER function.
create policy assignments_select_own on assignments for select to app_authenticated
  using (giver_id = app_my_participant_id(event_id));

-- messages: readable only via own assignment (giver). Writes only via SECURITY DEFINER functions.
create policy messages_select_own on messages for select to app_authenticated
  using (app_owns_assignment(assignment_id));

-- deliveries: only your own delivered letter
create policy deliveries_select_own on deliveries for select to app_authenticated
  using (recipient_participant_id = app_my_participant_id(event_id) and delivery_status = 'DELIVERED');

-- notifications & assignment generations: organiser of the event only
create policy notifications_select_organiser on notifications for select to app_authenticated
  using (app_is_event_organiser(event_id));
create policy generations_select_organiser on assignment_generations for select to app_authenticated
  using (app_is_event_organiser(event_id));

-- audit_events & password_resets: no app-role access at all (no policies, no grants)

-- ============================================================
-- GRANTS for app role (RLS still applies)
-- ============================================================
grant select, insert, update on users to app_authenticated;
grant select on sessions to app_authenticated;
grant select, insert, update on events to app_authenticated;
grant select, insert, update, delete on participants to app_authenticated;
grant select, insert, update, delete on invitations to app_authenticated;
grant select on assignments to app_authenticated;
grant select on messages to app_authenticated;
grant select on deliveries to app_authenticated;
grant select on notifications to app_authenticated;
grant select on assignment_generations to app_authenticated;

grant execute on function app_uid() to app_authenticated;
grant execute on function app_is_event_organiser(uuid) to app_authenticated;
grant execute on function app_is_event_participant(uuid) to app_authenticated;
grant execute on function app_my_participant_id(uuid) to app_authenticated;
grant execute on function app_owns_assignment(uuid) to app_authenticated;
