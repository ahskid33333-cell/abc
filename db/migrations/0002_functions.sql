-- ============================================================
-- Secret Santa: Words Edition — server-side database functions
-- All privileged operations are SECURITY DEFINER and validate the
-- acting user inside the function. NO sender information is ever
-- returned by recipient-facing functions.
-- ============================================================

-- ---------- 1. Assignment generation (atomic, locked, validated) ----------
create or replace function fn_generate_assignments(
  p_event uuid,
  p_actor uuid,
  p_pairs jsonb,
  p_run_id uuid,
  p_kind text default 'INITIAL'
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_ev events%rowtype;
  v_count integer;
  v_registered integer;
  v_covered integer;
  v_run integer;
  v_giver uuid;
begin
  if p_kind not in ('INITIAL','RECOVERY') then raise exception 'INVALID_KIND'; end if;
  if p_pairs is null or jsonb_typeof(p_pairs) <> 'array' then raise exception 'INVALID_ASSIGNMENT_SET'; end if;

  select * into v_ev from events where id = p_event for update;
  if not found then raise exception 'EVENT_NOT_FOUND'; end if;
  if v_ev.organiser_id <> p_actor then raise exception 'FORBIDDEN'; end if;
  if v_ev.status = 'CANCELLED' then raise exception 'EVENT_CANCELLED'; end if;

  if p_kind = 'INITIAL' then
    if v_ev.assignments_locked_at is not null then raise exception 'ASSIGNMENTS_LOCKED'; end if;
    if v_ev.status not in ('REGISTRATION_CLOSED') then raise exception 'REGISTRATION_NOT_CLOSED'; end if;
  else
    if v_ev.status <> 'ASSIGNED' then raise exception 'RECOVERY_NOT_ALLOWED'; end if;
    if exists (
      select 1 from messages m join assignments a on a.id = m.assignment_id
      where m.event_id = p_event and (m.status = 'SUBMITTED' or btrim(m.content) <> '')
    ) then raise exception 'RECOVERY_LOCKED_MESSAGES_EXIST'; end if;
    if exists (select 1 from deliveries where event_id = p_event) then raise exception 'RECOVERY_LOCKED_DELIVERIES_EXIST'; end if;
    -- Remove previous (draft-only) round
    delete from messages where event_id = p_event;
    delete from assignments where event_id = p_event;
  end if;

  select count(*) into v_count from jsonb_array_elements(p_pairs);
  select count(*) into v_registered from participants where event_id = p_event and status = 'REGISTERED';
  if v_registered < v_ev.min_participants then raise exception 'TOO_FEW_PARTICIPANTS'; end if;
  if v_count <> v_registered then raise exception 'PARTICIPANT_SET_MISMATCH'; end if;

  -- every giver exactly once, every recipient exactly once
  select count(distinct x->>'giver_id') into v_covered from jsonb_array_elements(p_pairs) x;
  if v_covered <> v_count then raise exception 'DUPLICATE_GIVER'; end if;
  select count(distinct x->>'recipient_id') into v_covered from jsonb_array_elements(p_pairs) x;
  if v_covered <> v_count then raise exception 'DUPLICATE_RECIPIENT'; end if;

  -- no self assignment
  if exists (select 1 from jsonb_array_elements(p_pairs) x where x->>'giver_id' = x->>'recipient_id') then
    raise exception 'SELF_ASSIGNMENT';
  end if;

  -- every id must be a REGISTERED participant of this event
  if exists (
    select 1 from jsonb_array_elements(p_pairs) x
    left join participants p on p.id::text = x->>'giver_id' and p.event_id = p_event and p.status = 'REGISTERED'
    where p.id is null
  ) or exists (
    select 1 from jsonb_array_elements(p_pairs) x
    left join participants p on p.id::text = x->>'recipient_id' and p.event_id = p_event and p.status = 'REGISTERED'
    where p.id is null
  ) then raise exception 'PARTICIPANT_SET_MISMATCH'; end if;

  select coalesce(max(run_number), 0) + 1 into v_run from assignment_generations where event_id = p_event;

  insert into assignment_generations(id, event_id, run_number, kind, participant_count, status, created_by)
  values (p_run_id, p_event, v_run, p_kind, v_count, 'SUCCESS', p_actor);

  insert into assignments(event_id, giver_id, recipient_id, generation_run_id)
  select p_event, (x->>'giver_id')::uuid, (x->>'recipient_id')::uuid, p_run_id
  from jsonb_array_elements(p_pairs) x;

  update events
     set status = 'ASSIGNED',
         assignments_generated_at = coalesce(assignments_generated_at, now()),
         assignments_locked_at = coalesce(assignments_locked_at, now()),
         updated_at = now()
   where id = p_event;

  insert into audit_events(event_id, actor_user_id, action, target_type, target_id, metadata)
  values (p_event, p_actor, 'ASSIGNMENTS_GENERATED', 'event', p_event,
          jsonb_build_object('kind', p_kind, 'participants', v_count, 'run', v_run));

  return jsonb_build_object('run_number', v_run, 'participant_count', v_count, 'kind', p_kind);
end $$;

create or replace function fn_record_generation_failure(
  p_event uuid, p_actor uuid, p_run_id uuid, p_kind text, p_reason text
) returns void
language plpgsql security definer set search_path = public as $$
declare v_run integer;
begin
  select coalesce(max(run_number), 0) + 1 into v_run from assignment_generations where event_id = p_event;
  insert into assignment_generations(id, event_id, run_number, kind, participant_count, status, failure_reason, created_by)
  values (p_run_id, p_event, v_run, coalesce(p_kind, 'INITIAL'),
          (select count(*) from participants where event_id = p_event and status = 'REGISTERED'),
          'FAILED', left(coalesce(p_reason, 'unknown'), 500), p_actor);
  insert into audit_events(event_id, actor_user_id, action, target_type, target_id, metadata)
  values (p_event, p_actor, 'ASSIGNMENTS_FAILED', 'event', p_event, jsonb_build_object('reason', p_reason));
end $$;

-- ---------- 2. Participant-facing views ----------
create or replace function fn_my_participant(p_event uuid, p_actor uuid) returns participants%rowtype
language sql stable security definer set search_path = public as $$
  select * from participants
  where event_id = p_event and user_id = p_actor and status = 'REGISTERED'
$$;

create or replace function fn_event_participant_view(p_event uuid, p_actor uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_ev events%rowtype;
  v_part participants%rowtype;
  v_assign assignments%rowtype;
  v_recipient participants%rowtype;
  v_msg messages%rowtype;
  v_del deliveries%rowtype;
  v_assigned_to_me boolean;
  v_locked boolean;
begin
  select * into v_ev from events where id = p_event;
  if not found then raise exception 'EVENT_NOT_FOUND'; end if;
  select * into v_part from participants where event_id = p_event and user_id = p_actor and status = 'REGISTERED';
  if not found then raise exception 'FORBIDDEN'; end if;

  select * into v_assign from assignments where event_id = p_event and giver_id = v_part.id;
  if v_assign.id is not null and v_ev.status in ('ASSIGNED','MESSAGE_SUBMISSION','READY_FOR_DELIVERY','DELIVERED','COMPLETED') then
    select * into v_recipient from participants where id = v_assign.recipient_id;
    if v_recipient.id is null or v_recipient.status <> 'REGISTERED' then
      -- the recipient withdrew: assignments are stale and must be recovered by the organiser
      v_assign.id := null;
    else
      select * into v_msg from messages where assignment_id = v_assign.id;
    end if;
  end if;

  select exists(select 1 from assignments where event_id = p_event and recipient_id = v_part.id) into v_assigned_to_me;
  select * into v_del from deliveries where event_id = p_event and recipient_participant_id = v_part.id and delivery_status = 'DELIVERED';

  v_locked := v_ev.status not in ('ASSIGNED','MESSAGE_SUBMISSION')
              or v_assign.id is null
              or now() >= v_ev.submission_deadline
              or coalesce(v_msg.status, 'DRAFT') = 'SUBMITTED';

  return jsonb_build_object(
    'event', jsonb_build_object(
      'id', v_ev.id, 'name', v_ev.name, 'description', v_ev.description,
      'welcome_message', v_ev.welcome_message, 'timezone', v_ev.timezone,
      'status', v_ev.status,
      'registration_open_at', v_ev.registration_open_at,
      'registration_close_at', v_ev.registration_close_at,
      'submission_deadline', v_ev.submission_deadline,
      'delivery_at', v_ev.delivery_at,
      'identity_reveal_enabled', v_ev.identity_reveal_enabled,
      'max_message_length', v_ev.max_message_length
    ),
    'participant', jsonb_build_object('id', v_part.id, 'name', v_part.name, 'email', v_part.email),
    'assignment', case when v_assign.id is null then null else jsonb_build_object(
      'has_assignment', true,
      'recipient_name', v_recipient.name,
      'recipient_first_name', split_part(btrim(v_recipient.name), ' ', 1),
      'assigned_at', v_assign.created_at
    ) end,
    'message', jsonb_build_object(
      'status', coalesce(v_msg.status, 'NOT_STARTED'),
      'content', coalesce(v_msg.content, ''),
      'submitted_at', v_msg.submitted_at,
      'updated_at', v_msg.updated_at,
      'locked', v_locked,
      'deadline', v_ev.submission_deadline,
      'max_length', v_ev.max_message_length
    ),
    'receiving', jsonb_build_object(
      'will_receive', v_assigned_to_me,
      'letter_available', v_del.id is not null,
      'delivered_at', v_del.delivered_at,
      'read_at', v_del.read_at
    )
  );
end $$;

create or replace function fn_save_message(p_event uuid, p_actor uuid, p_content text, p_submit boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_ev events%rowtype;
  v_part participants%rowtype;
  v_assign assignments%rowtype;
  v_msg messages%rowtype;
  v_clean text;
begin
  select * into v_ev from events where id = p_event for update;
  if not found then raise exception 'EVENT_NOT_FOUND'; end if;
  if v_ev.status = 'CANCELLED' then raise exception 'EVENT_CANCELLED'; end if;
  select * into v_part from participants where event_id = p_event and user_id = p_actor and status = 'REGISTERED';
  if not found then raise exception 'NOT_A_PARTICIPANT'; end if;
  select * into v_assign from assignments where event_id = p_event and giver_id = v_part.id;
  if not found then raise exception 'NOT_ASSIGNED'; end if;
  if not exists (select 1 from participants where id = v_assign.recipient_id and status = 'REGISTERED') then
    raise exception 'ASSIGNMENTS_STALE';
  end if;

  -- Normalise line endings, limit size
  v_clean := replace(replace(coalesce(p_content, ''), E'\r\n', E'\n'), E'\r', E'\n');
  if char_length(v_clean) > v_ev.max_message_length then raise exception 'MESSAGE_TOO_LONG'; end if;

  select * into v_msg from messages where assignment_id = v_assign.id for update;

  if coalesce(v_msg.status, '') = 'SUBMITTED' then
    if coalesce(p_submit, false) then
      return jsonb_build_object('status', 'SUBMITTED', 'already_submitted', true,
                                'submitted_at', v_msg.submitted_at, 'updated_at', v_msg.updated_at);
    end if;
    raise exception 'MESSAGE_ALREADY_SUBMITTED';
  end if;

  if v_ev.status not in ('ASSIGNED','MESSAGE_SUBMISSION') or now() >= v_ev.submission_deadline then
    raise exception 'SUBMISSION_CLOSED';
  end if;

  if coalesce(p_submit, false) and btrim(v_clean) = '' then raise exception 'EMPTY_MESSAGE'; end if;

  if v_msg.id is null then
    insert into messages(event_id, assignment_id, content, status, submitted_at)
    values (p_event, v_assign.id, v_clean,
            case when coalesce(p_submit,false) then 'SUBMITTED' else 'DRAFT' end,
            case when coalesce(p_submit,false) then now() else null end)
    returning * into v_msg;
  else
    update messages
       set content = v_clean,
           status = case when coalesce(p_submit,false) then 'SUBMITTED' else status end,
           submitted_at = case when coalesce(p_submit,false) then coalesce(submitted_at, now()) else submitted_at end,
           updated_at = now()
     where id = v_msg.id
    returning * into v_msg;
  end if;

  if coalesce(p_submit,false) then
    if v_ev.status = 'ASSIGNED' then
      update events set status = 'MESSAGE_SUBMISSION', updated_at = now() where id = p_event;
    end if;
    insert into audit_events(event_id, actor_user_id, action, target_type, target_id)
    values (p_event, p_actor, 'MESSAGE_SUBMITTED', 'message', v_msg.id);
  end if;

  return jsonb_build_object('status', v_msg.status, 'submitted_at', v_msg.submitted_at,
                            'updated_at', v_msg.updated_at, 'already_submitted', false);
end $$;

create or replace function fn_get_my_letter(p_event uuid, p_actor uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', d.id,
    'content', m.content,
    'delivered_at', d.delivered_at,
    'read_at', d.read_at,
    'event_name', e.name,
    'delivery_at', e.delivery_at
  )
  from deliveries d
  join messages m on m.id = d.message_id
  join participants p on p.id = d.recipient_participant_id
  join events e on e.id = d.event_id
  where d.event_id = p_event
    and p.user_id = p_actor
    and p.status = 'REGISTERED'
    and d.delivery_status = 'DELIVERED'
    and e.status in ('DELIVERED','COMPLETED')
$$;

create or replace function fn_mark_letter_read(p_event uuid, p_actor uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_read timestamptz;
begin
  select d.id, coalesce(d.read_at, now()) into v_id, v_read
  from deliveries d
  join participants p on p.id = d.recipient_participant_id
  join events e on e.id = d.event_id
  where d.event_id = p_event and p.user_id = p_actor and p.status = 'REGISTERED'
    and d.delivery_status = 'DELIVERED' and e.status in ('DELIVERED','COMPLETED')
  for update of d;
  if v_id is null then raise exception 'LETTER_NOT_AVAILABLE'; end if;
  update deliveries set read_at = coalesce(read_at, now()) where id = v_id;
  return jsonb_build_object('read_at', v_read);
end $$;

create or replace function fn_my_events(p_actor uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(row_obj order by (row_obj->>'delivery_at')::timestamptz desc), '[]'::jsonb)
  from (
    select jsonb_build_object(
      'id', e.id, 'name', e.name, 'description', e.description, 'status', e.status,
      'timezone', e.timezone,
      'registration_close_at', e.registration_close_at,
      'submission_deadline', e.submission_deadline,
      'delivery_at', e.delivery_at,
      'identity_reveal_enabled', e.identity_reveal_enabled,
      'is_organiser', e.organiser_id = p_actor,
      'participant_status', p.status,
      'assignment_ready', exists(select 1 from assignments a where a.event_id = e.id and a.giver_id = p.id),
      'message_status', (
        select coalesce(m.status, 'NOT_STARTED') from assignments a
        left join messages m on m.assignment_id = a.id
        where a.event_id = e.id and a.giver_id = p.id
      ),
      'letter_available', exists(
        select 1 from deliveries d where d.event_id = e.id and d.recipient_participant_id = p.id and d.delivery_status = 'DELIVERED'
      ),
      'letter_read', exists(
        select 1 from deliveries d where d.event_id = e.id and d.recipient_participant_id = p.id and d.read_at is not null
      )
    ) as row_obj
    from participants p join events e on e.id = p.event_id
    where p.user_id = p_actor and p.status = 'REGISTERED'
  ) s
$$;

-- ---------- 3. Organiser-only operational views (no content, no mapping) ----------
create or replace function fn_event_admin_stats(p_event uuid, p_actor uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_organiser uuid;
  v_participants jsonb;
  v_counts jsonb;
begin
  select organiser_id into v_organiser from events where id = p_event;
  if v_organiser is null then raise exception 'EVENT_NOT_FOUND'; end if;
  if v_organiser <> p_actor then raise exception 'FORBIDDEN'; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id,
      'name', p.name,
      'email', p.email,
      'status', p.status,
      'submission_status', case
        when p.status <> 'REGISTERED' then 'NOT_APPLICABLE'
        when m.status is not null then m.status
        when a.id is not null then 'NOT_STARTED'
        else 'NOT_ASSIGNED' end,
      'submitted_at', m.submitted_at,
      'has_letter', d.id is not null,
      'letter_read', d.read_at is not null,
      'letter_read_at', d.read_at
    ) order by lower(p.name)), '[]'::jsonb)
  into v_participants
  from participants p
  left join assignments a on a.event_id = p.event_id and a.giver_id = p.id
  left join messages m on m.assignment_id = a.id
  left join deliveries d on d.event_id = p.event_id and d.recipient_participant_id = p.id
  where p.event_id = p_event;

  select jsonb_build_object(
    'registered', count(*) filter (where p.status = 'REGISTERED'),
    'invited', count(*) filter (where p.status = 'INVITED'),
    'withdrawn', count(*) filter (where p.status = 'WITHDRAWN'),
    'submitted', count(*) filter (where p.status = 'REGISTERED' and m.status = 'SUBMITTED'),
    'draft', count(*) filter (where p.status = 'REGISTERED' and m.status = 'DRAFT'),
    'not_started', count(*) filter (where p.status = 'REGISTERED' and a.id is not null and m.id is null),
    'letters_delivered', count(*) filter (where d.id is not null),
    'letters_read', count(*) filter (where d.read_at is not null),
    'recipients_assigned', count(*) filter (where p.status = 'REGISTERED' and a.id is not null)
  ) into v_counts
  from participants p
  left join assignments a on a.event_id = p.event_id and a.giver_id = p.id
  left join messages m on m.assignment_id = a.id
  left join deliveries d on d.event_id = p_event and d.recipient_participant_id = p.id
  where p.event_id = p_event;

  -- missing letters: registered recipient without a delivered letter after delivery happened
  v_counts := v_counts || jsonb_build_object(
    'missing_letters', (
      select count(*) from assignments a
      join events e on e.id = a.event_id
      left join messages m on m.assignment_id = a.id and m.status = 'SUBMITTED'
      left join deliveries d on d.event_id = a.event_id and d.recipient_participant_id = a.recipient_id
      where a.event_id = p_event and (m.id is null or (e.status in ('DELIVERED','COMPLETED') and d.id is null))
    ),
    'pending_letters', (
      select count(*) from assignments a
      left join messages m on m.assignment_id = a.id and m.status = 'SUBMITTED'
      left join deliveries d on d.event_id = a.event_id and d.recipient_participant_id = a.recipient_id
      where a.event_id = p_event and m.id is not null and d.id is null
    )
  );

  return jsonb_build_object('participants', v_participants, 'counts', v_counts);
end $$;

-- ---------- 4. Delivery engine (idempotent) ----------
create or replace function fn_process_event_delivery(p_event uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_ev events%rowtype;
  v_inserted integer := 0;
  v_submitted integer := 0;
  v_missing integer := 0;
begin
  select * into v_ev from events where id = p_event for update;
  if not found then return jsonb_build_object('skipped', 'EVENT_NOT_FOUND'); end if;
  if v_ev.status = 'CANCELLED' then return jsonb_build_object('skipped', 'CANCELLED'); end if;
  if v_ev.status in ('DELIVERED','COMPLETED') then return jsonb_build_object('skipped', 'ALREADY_DELIVERED'); end if;
  if v_ev.status not in ('ASSIGNED','MESSAGE_SUBMISSION','READY_FOR_DELIVERY') then
    return jsonb_build_object('skipped', 'NOT_ELIGIBLE');
  end if;
  if v_ev.assignments_generated_at is null then return jsonb_build_object('skipped', 'NO_ASSIGNMENTS'); end if;
  if v_ev.released_at is null and now() < v_ev.delivery_at then return jsonb_build_object('skipped', 'NOT_DUE'); end if;

  select count(*) into v_submitted from messages where event_id = p_event and status = 'SUBMITTED';
  if v_submitted = 0 then return jsonb_build_object('skipped', 'NO_SUBMITTED_MESSAGES'); end if;

  insert into deliveries(event_id, recipient_participant_id, message_id, delivery_status, delivered_at)
  select a.event_id, a.recipient_id, m.id, 'DELIVERED', now()
  from assignments a
  join messages m on m.assignment_id = a.id and m.status = 'SUBMITTED'
  join participants rp on rp.id = a.recipient_id and rp.status = 'REGISTERED'
  where a.event_id = p_event
  on conflict (event_id, recipient_participant_id) do nothing;

  get diagnostics v_inserted = row_count;

  select count(*) into v_missing
  from assignments a
  left join messages m on m.assignment_id = a.id and m.status = 'SUBMITTED'
  -- previously delivered keeps recipient covered
  left join deliveries d on d.event_id = a.event_id and d.recipient_participant_id = a.recipient_id and d.delivery_status = 'DELIVERED'
  where a.event_id = p_event and m.id is null and d.id is null;

  update events
     set status = 'DELIVERED',
         released_at = coalesce(released_at, now()),
         delivered_at = coalesce(delivered_at, now()),
         updated_at = now()
   where id = p_event;

  insert into audit_events(event_id, actor_user_id, action, target_type, target_id, metadata)
  values (p_event, null, 'MESSAGES_DELIVERED', 'event', p_event,
          jsonb_build_object('delivered', v_inserted, 'missing', v_missing));

  return jsonb_build_object('delivered', v_inserted, 'missing_messages', v_missing);
end $$;

create or replace function fn_release_event(p_event uuid, p_actor uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_ev events%rowtype; v_submitted integer;
begin
  select * into v_ev from events where id = p_event for update;
  if not found then raise exception 'EVENT_NOT_FOUND'; end if;
  if v_ev.organiser_id <> p_actor then raise exception 'FORBIDDEN'; end if;
  if v_ev.status = 'CANCELLED' then raise exception 'EVENT_CANCELLED'; end if;
  if v_ev.status in ('DELIVERED','COMPLETED') then raise exception 'ALREADY_DELIVERED'; end if;
  if v_ev.assignments_generated_at is null then raise exception 'NO_ASSIGNMENTS'; end if;
  if v_ev.status not in ('ASSIGNED','MESSAGE_SUBMISSION','READY_FOR_DELIVERY') then raise exception 'NOT_READY_FOR_DELIVERY'; end if;
  select count(*) into v_submitted from messages where event_id = p_event and status = 'SUBMITTED';
  if v_submitted = 0 then raise exception 'NO_SUBMITTED_MESSAGES'; end if;
  update events set released_at = coalesce(released_at, now()), updated_at = now() where id = p_event;
  insert into audit_events(event_id, actor_user_id, action, target_type, target_id)
  values (p_event, p_actor, 'DELIVERY_RELEASED', 'event', p_event);
  return fn_process_event_delivery(p_event);
end $$;

create or replace function fn_list_pending_delivery_emails(p_limit integer default 100) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select jsonb_build_object(
      'delivery_id', d.id,
      'event_id', d.event_id,
      'event_name', e.name,
      'recipient_name', p.name,
      'recipient_email', p.email
    ) as x
    from deliveries d
    join events e on e.id = d.event_id
    join participants p on p.id = d.recipient_participant_id
    where d.delivery_status = 'DELIVERED' and d.email_status = 'NOT_SENT'
    order by d.delivered_at
    limit p_limit
  ) s
$$;

create or replace function fn_mark_delivery_email(p_delivery uuid, p_status text, p_provider_id text, p_error text) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_count integer;
begin
  update deliveries
     set email_status = p_status,
         email_sent_at = case when p_status = 'SENT' then now() else null end,
         email_error = case when p_status = 'SENT' then null else left(coalesce(p_error, 'unknown'), 500) end
   where id = p_delivery and email_status = 'NOT_SENT';
  get diagnostics v_count = row_count;
  return v_count > 0;
end $$;

create or replace function fn_tick_events() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r record;
  v_result jsonb := '{}'::jsonb;
  v_deliveries jsonb := '[]'::jsonb;
  v_closed integer := 0;
  v_ready integer := 0;
begin
  -- open registration when the scheduled opening time arrives
  update events set status = 'REGISTRATION_OPEN', updated_at = now()
   where status = 'DRAFT' and cancelled_at is null
     and registration_open_at <= now() and registration_close_at > now();

  update events set status = 'REGISTRATION_CLOSED', updated_at = now()
   where status = 'REGISTRATION_OPEN' and registration_close_at <= now();
  get diagnostics v_closed = row_count;

  update events set status = 'READY_FOR_DELIVERY', updated_at = now()
   where status = 'MESSAGE_SUBMISSION' and submission_deadline <= now();
  get diagnostics v_ready = row_count;

  for r in
    select id from events
    where status in ('ASSIGNED','MESSAGE_SUBMISSION','READY_FOR_DELIVERY')
      and assignments_generated_at is not null
      and (released_at is not null or delivery_at <= now())
    order by delivery_at
    limit 50
  loop
    v_deliveries := v_deliveries || jsonb_build_object('event_id', r.id, 'result', fn_process_event_delivery(r.id));
  end loop;

  v_result := jsonb_build_object('registration_closed', v_closed, 'ready_for_delivery', v_ready, 'deliveries', v_deliveries);
  return v_result;
end $$;

-- ---------- 5. Organiser lifecycle actions ----------
create or replace function fn_complete_event(p_event uuid, p_actor uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_ev events%rowtype;
begin
  select * into v_ev from events where id = p_event for update;
  if not found then raise exception 'EVENT_NOT_FOUND'; end if;
  if v_ev.organiser_id <> p_actor then raise exception 'FORBIDDEN'; end if;
  if v_ev.status <> 'DELIVERED' then raise exception 'EVENT_NOT_DELIVERED'; end if;
  update events set status = 'COMPLETED', completed_at = now(), updated_at = now() where id = p_event;
  insert into audit_events(event_id, actor_user_id, action, target_type, target_id)
  values (p_event, p_actor, 'EVENT_COMPLETED', 'event', p_event);
  return jsonb_build_object('status', 'COMPLETED');
end $$;

create or replace function fn_withdraw_participant(p_event uuid, p_actor uuid, p_participant uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_ev events%rowtype; v_part participants%rowtype;
begin
  select * into v_ev from events where id = p_event for update;
  if not found then raise exception 'EVENT_NOT_FOUND'; end if;
  if v_ev.organiser_id <> p_actor then raise exception 'FORBIDDEN'; end if;
  if v_ev.status in ('CANCELLED','DELIVERED','COMPLETED') then raise exception 'EVENT_LOCKED'; end if;
  select * into v_part from participants where id = p_participant and event_id = p_event;
  if not found then raise exception 'PARTICIPANT_NOT_FOUND'; end if;
  if v_part.status = 'WITHDRAWN' then return jsonb_build_object('status', 'WITHDRAWN', 'requires_regeneration', false); end if;

  if v_ev.assignments_generated_at is null then
    raise exception 'USE_REMOVE_BEFORE_ASSIGNMENTS';
  end if;

  -- After assignment: only possible while the assignment set can still be recovered
  if v_ev.status <> 'ASSIGNED' then raise exception 'WITHDRAWAL_LOCKED'; end if;
  if exists (
    select 1 from messages m join assignments a on a.id = m.assignment_id
    where m.event_id = p_event and (m.status = 'SUBMITTED' or btrim(m.content) <> '')
  ) then raise exception 'WITHDRAWAL_LOCKED'; end if;

  update participants set status = 'WITHDRAWN', withdrawn_at = now(), updated_at = now() where id = p_participant;
  insert into audit_events(event_id, actor_user_id, action, target_type, target_id)
  values (p_event, p_actor, 'PARTICIPANT_WITHDRAWN', 'participant', p_participant);
  return jsonb_build_object('status', 'WITHDRAWN', 'requires_regeneration', true);
end $$;

create or replace function fn_get_reveal(p_event uuid, p_actor uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_ev events%rowtype; v_is_participant boolean; v_my_sender text;
begin
  select * into v_ev from events where id = p_event;
  if not found then raise exception 'EVENT_NOT_FOUND'; end if;
  select exists(select 1 from participants where event_id = p_event and user_id = p_actor and status = 'REGISTERED') into v_is_participant;
  if v_ev.organiser_id <> p_actor and not v_is_participant then raise exception 'FORBIDDEN'; end if;
  if not v_ev.identity_reveal_enabled then raise exception 'REVEAL_DISABLED'; end if;
  if v_ev.status <> 'COMPLETED' then raise exception 'EVENT_NOT_COMPLETED'; end if;

  select g.name into v_my_sender
  from assignments a
  join participants g on g.id = a.giver_id
  join participants r on r.id = a.recipient_id
  where a.event_id = p_event and r.user_id = p_actor;

  return jsonb_build_object(
    'event_name', v_ev.name,
    'completed_at', v_ev.completed_at,
    'pairs', (
      select coalesce(jsonb_agg(jsonb_build_object('giver_name', g.name, 'recipient_name', r.name) order by lower(g.name)), '[]'::jsonb)
      from assignments a
      join participants g on g.id = a.giver_id
      join participants r on r.id = a.recipient_id
      where a.event_id = p_event
    ),
    'my_sender_name', v_my_sender
  );
end $$;

grant execute on function fn_tick_events() to app_authenticated;
grant execute on function fn_my_events(uuid) to app_authenticated;
grant execute on function fn_event_participant_view(uuid, uuid) to app_authenticated;
grant execute on function fn_get_my_letter(uuid, uuid) to app_authenticated;
grant execute on function fn_mark_letter_read(uuid, uuid) to app_authenticated;
grant execute on function fn_get_reveal(uuid, uuid) to app_authenticated;
