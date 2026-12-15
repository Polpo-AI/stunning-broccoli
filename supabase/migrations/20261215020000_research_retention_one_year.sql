-- Informativa padel-research-privacy-v4: le risposte alle survey si conservano 12 mesi (prima 90 giorni).
-- Vale solo per le risposte date con la v4: quelle raccolte con v2/v3 mantengono la scadenza a 90 giorni promessa allora.
-- I recapiti restano a 90 giorni. Le prove di consenso restano a 24 mesi.
-- Transizione: le RPC accettano v2, v3 e v4, così il deploy in corso (v3) continua a salvare finché non parte quello v4.
alter table research_private.survey_contacts drop constraint survey_contacts_privacy_version_check;
alter table research_private.survey_contacts
  add constraint survey_contacts_privacy_version_check
  check (privacy_version in ('padel-research-privacy-v1', 'padel-research-privacy-v2', 'padel-research-privacy-v3', 'padel-research-privacy-v4'));
alter table research_private.consent_evidence drop constraint consent_evidence_privacy_version_check;
alter table research_private.consent_evidence
  add constraint consent_evidence_privacy_version_check
  check (privacy_version in ('padel-research-privacy-v1', 'padel-research-privacy-v2', 'padel-research-privacy-v3', 'padel-research-privacy-v4'));

create or replace function public.research_submit_response(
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
  if p_privacy_version is null or p_privacy_version not in ('padel-research-privacy-v2', 'padel-research-privacy-v3', 'padel-research-privacy-v4') then raise exception 'invalid_consent'; end if;
  if p_audience = 'circoli' and p_survey_version = 'padel-clubs-v6' then
    if p_age_band is distinct from 'not_collected' then raise exception 'invalid_consent'; end if;
  elsif p_age_band is null or p_age_band not in ('14_17','18_plus') then
    raise exception 'invalid_consent';
  end if;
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
  -- v4: le risposte (mai i recapiti) si conservano 12 mesi invece di 90 giorni.
  if p_privacy_version = 'padel-research-privacy-v4' then
    update research_private.survey_responses set expires_at = acquired_at + interval '12 months' where id = v_id;
  end if;
  insert into research_private.consent_evidence(purpose,subject_hash,privacy_version,age_band) values ('response',p_idempotency_hash,p_privacy_version,p_age_band);
  return query select 'accepted'::text, v_id;
end;
$$;

create or replace function public.research_submit_contact(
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
  if p_age_band is distinct from '18_plus' or p_privacy_version is null or p_privacy_version not in ('padel-research-privacy-v2', 'padel-research-privacy-v3', 'padel-research-privacy-v4') then raise exception 'invalid_consent'; end if;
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

-- Revoca: l'avviso di cancellazione email vale per le risposte notificate (v3 e v4).
create or replace function public.research_withdraw(p_purpose text,p_subject_hash text,p_ip_hash text)
returns table(code text, email_notified boolean) language plpgsql security invoker set search_path=pg_catalog,research_private as $$
declare
  v_notified boolean;
begin
  if p_purpose is null or p_purpose not in ('response','contact') or p_subject_hash is null or p_subject_hash !~ '^[0-9a-f]{64}$' then raise exception 'invalid_receipt'; end if;
  if not research_private.take_rate_slot('withdrawal', p_ip_hash, 10) then return query select 'rate_limited'::text, false; return; end if;
  -- Serialize revoke against the same receipt's submission, including retries.
  perform pg_advisory_xact_lock(hashtextextended(p_subject_hash,0));
  v_notified := p_purpose = 'response' and exists(
    select 1 from research_private.consent_evidence
    where purpose='response' and subject_hash=p_subject_hash and privacy_version in ('padel-research-privacy-v3','padel-research-privacy-v4'));
  update research_private.consent_evidence set withdrawn_at=coalesce(withdrawn_at,now()) where purpose=p_purpose and subject_hash=p_subject_hash;
  if p_purpose='response' then delete from research_private.survey_responses where idempotency_hash=p_subject_hash;
  else delete from research_private.survey_contacts where idempotency_hash=p_subject_hash; end if;
  return query select 'revoked'::text, v_notified;
end; $$;
revoke all on function public.research_withdraw(text,text,text) from public,anon,authenticated;
grant execute on function public.research_withdraw(text,text,text) to service_role;

-- Tetto email: conta le risposte notificate v3 e v4.
-- Tetto globale alle email di notifica delle risposte (rilievo Codex security P2): al massimo 40 nelle ultime 24 ore,
-- così un invio automatizzato non satura info@ né la quota Resend condivisa con /contatti. Le risposte oltre il tetto
-- restano salvate e si leggono dal SQL Editor; solo l'email non parte.
create or replace function public.research_notification_allowed()
returns boolean language sql stable security invoker set search_path = pg_catalog, research_private as $$
  select count(*) <= 40 from research_private.consent_evidence
  where purpose = 'response' and privacy_version in ('padel-research-privacy-v3', 'padel-research-privacy-v4') and acquired_at > now() - interval '1 day';
$$;
revoke all on function public.research_notification_allowed() from public, anon, authenticated;
grant execute on function public.research_notification_allowed() to service_role;
