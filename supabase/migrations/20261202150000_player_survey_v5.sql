-- Player survey v5 (padel and tennis) and privacy notice v2. Additive only:
-- no row is deleted or rewritten, historical v2/v4 responses and v1 consents stay valid.
-- The previous RPC signatures are kept, so the deployed site keeps working until the new code ships;
-- PostgREST resolves the new overloads by their distinct named arguments.
begin;

alter table research_private.survey_responses
  drop constraint survey_responses_survey_version_check;
alter table research_private.survey_responses
  add constraint survey_responses_survey_version_check
  check (survey_version in ('padel-surveys-v2', 'padel-surveys-v4', 'padel-players-v5'));

-- Optional free text ("Altro", zone) kept outside `answers`, so response_distribution never shows it.
alter table research_private.survey_responses
  add column answer_texts jsonb
  check (answer_texts is null or (jsonb_typeof(answer_texts) = 'object' and octet_length(answer_texts::text) <= 2048));
alter table research_private.survey_responses
  add constraint survey_responses_texts_players_only check (answer_texts is null or survey_type = 'giocatori');

-- Callback by email or phone, with an optional name. Still no link to responses.
alter table research_private.survey_contacts alter column email drop not null;
alter table research_private.survey_contacts
  add column phone text check (phone is null or phone ~ '^\+?[0-9]{6,15}$'),
  add column contact_name text check (contact_name is null or char_length(contact_name) <= 80);
alter table research_private.survey_contacts
  add constraint survey_contacts_channel_check check (email is not null or phone is not null);

alter table research_private.survey_contacts drop constraint survey_contacts_privacy_version_check;
alter table research_private.survey_contacts
  add constraint survey_contacts_privacy_version_check
  check (privacy_version in ('padel-research-privacy-v1', 'padel-research-privacy-v2'));
alter table research_private.consent_evidence drop constraint consent_evidence_privacy_version_check;
alter table research_private.consent_evidence
  add constraint consent_evidence_privacy_version_check
  check (privacy_version in ('padel-research-privacy-v1', 'padel-research-privacy-v2'));

create function public.research_submit_response(
  p_audience text,
  p_survey_version text,
  p_answers jsonb,
  p_answer_texts jsonb,
  p_priority_detail text,
  p_idempotency_hash text,
  p_payload_hash text,
  p_ip_hash text,
  p_age_band text,
  p_privacy_version text
)
returns table(code text, response_id uuid)
language plpgsql
security invoker
set search_path = pg_catalog, research_private
as $$
declare
  v_id uuid;
  v_existing_hash text;
begin
  if p_age_band is null or p_age_band not in ('14_17','18_plus') or p_privacy_version is null or p_privacy_version <> 'padel-research-privacy-v2' then raise exception 'invalid_consent'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_hash,0));
  if exists(select 1 from research_private.consent_evidence where purpose='response' and subject_hash=p_idempotency_hash and withdrawn_at is not null) then
    return query select 'conflict'::text, null::uuid; return;
  end if;
  insert into research_private.survey_responses
    (survey_type, survey_version, answers, answer_texts, priority_detail, idempotency_hash, payload_hash)
  values (p_audience, p_survey_version, p_answers, p_answer_texts, p_priority_detail, p_idempotency_hash, p_payload_hash)
  on conflict (idempotency_hash) do nothing
  returning id into v_id;

  if v_id is null then
    select id, payload_hash into v_id, v_existing_hash
    from research_private.survey_responses where idempotency_hash = p_idempotency_hash;
    if v_existing_hash = p_payload_hash then return query select 'duplicate'::text, v_id; else return query select 'conflict'::text, null::uuid; end if;
    return;
  end if;
  if not research_private.take_rate_slot('response', p_ip_hash, 8) then
    delete from research_private.survey_responses where id = v_id;
    return query select 'rate_limited'::text, null::uuid;
    return;
  end if;
  insert into research_private.consent_evidence(purpose,subject_hash,privacy_version,age_band) values ('response',p_idempotency_hash,p_privacy_version,p_age_band);
  return query select 'accepted'::text, v_id;
end;
$$;

create function public.research_submit_contact(
  p_email text,
  p_phone text,
  p_contact_name text,
  p_research_contact boolean,
  p_marketing_opt_in boolean,
  p_privacy_version text,
  p_idempotency_hash text,
  p_payload_hash text,
  p_ip_hash text,
  p_age_band text
)
returns table(code text, contact_id uuid)
language plpgsql
security invoker
set search_path = pg_catalog, research_private
as $$
declare
  v_id uuid;
  v_existing_hash text;
begin
  if p_research_contact is distinct from true or p_marketing_opt_in is distinct from false then raise exception 'invalid_consent'; end if;
  -- v2: no contact details from minors.
  if p_age_band is distinct from '18_plus' or p_privacy_version is distinct from 'padel-research-privacy-v2' then raise exception 'invalid_consent'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_hash,0));
  if exists(select 1 from research_private.consent_evidence where purpose='contact' and subject_hash=p_idempotency_hash and withdrawn_at is not null) then
    return query select 'conflict'::text, null::uuid; return;
  end if;
  insert into research_private.survey_contacts
    (email, phone, contact_name, research_contact, marketing_opt_in, privacy_version, idempotency_hash, payload_hash)
  values (p_email, p_phone, p_contact_name, p_research_contact, p_marketing_opt_in, p_privacy_version, p_idempotency_hash, p_payload_hash)
  on conflict (idempotency_hash) do nothing
  returning id into v_id;

  if v_id is null then
    select id, payload_hash into v_id, v_existing_hash
    from research_private.survey_contacts where idempotency_hash = p_idempotency_hash;
    if v_existing_hash = p_payload_hash then return query select 'duplicate'::text, v_id; else return query select 'conflict'::text, null::uuid; end if;
    return;
  end if;
  if not research_private.take_rate_slot('contact', p_ip_hash, 5) then
    delete from research_private.survey_contacts where id = v_id;
    return query select 'rate_limited'::text, null::uuid;
    return;
  end if;
  insert into research_private.consent_evidence(purpose,subject_hash,privacy_version,age_band) values ('contact',p_idempotency_hash,p_privacy_version,p_age_band);
  return query select 'accepted'::text, v_id;
end;
$$;

revoke all on function public.research_submit_response(text,text,jsonb,jsonb,text,text,text,text,text,text) from public,anon,authenticated;
revoke all on function public.research_submit_contact(text,text,text,boolean,boolean,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.research_submit_response(text,text,jsonb,jsonb,text,text,text,text,text,text) to service_role;
grant execute on function public.research_submit_contact(text,text,text,boolean,boolean,text,text,text,text,text) to service_role;

comment on table research_private.survey_contacts is 'Voluntary research callback only (email or phone, optional name, adults only from v2). No marketing. Expires after 90 days.';
commit;
