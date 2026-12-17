-- Polpo-AI/team #195 (scelta di Davide in chat del 17/12/2026, «Codice nel link, risposte anonime»).
-- Ogni email di outreach ai circoli porta un codice opaco per circolo nel frammento del link (#c=…).
-- Il sito salva SOLO che quel codice ha compilato il questionario (giorno, nessun riferimento alla risposta) e lo mette
-- accanto alla richiesta di ricontatto, se il circolo la dà. Le risposte restano anonime: nessuna colonna le lega al codice.
-- Informativa padel-research-privacy-v5 (dice del codice). Transizione: le RPC accettano v2-v5, come per la v4.
alter table research_private.survey_contacts drop constraint survey_contacts_privacy_version_check;
alter table research_private.survey_contacts
  add constraint survey_contacts_privacy_version_check
  check (privacy_version in ('padel-research-privacy-v1', 'padel-research-privacy-v2', 'padel-research-privacy-v3', 'padel-research-privacy-v4', 'padel-research-privacy-v5'));
alter table research_private.consent_evidence drop constraint consent_evidence_privacy_version_check;
alter table research_private.consent_evidence
  add constraint consent_evidence_privacy_version_check
  check (privacy_version in ('padel-research-privacy-v1', 'padel-research-privacy-v2', 'padel-research-privacy-v3', 'padel-research-privacy-v4', 'padel-research-privacy-v5'));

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
  if p_privacy_version is null or p_privacy_version not in ('padel-research-privacy-v2', 'padel-research-privacy-v3', 'padel-research-privacy-v4', 'padel-research-privacy-v5') then raise exception 'invalid_consent'; end if;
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
  -- v4 e v5: le risposte (mai i recapiti) si conservano 12 mesi invece di 90 giorni.
  if p_privacy_version in ('padel-research-privacy-v4', 'padel-research-privacy-v5') then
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
  if p_age_band is distinct from '18_plus' or p_privacy_version is null or p_privacy_version not in ('padel-research-privacy-v2', 'padel-research-privacy-v3', 'padel-research-privacy-v4', 'padel-research-privacy-v5') then raise exception 'invalid_consent'; end if;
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

-- Revoca: l'avviso di cancellazione email vale per le risposte notificate (v3, v4 e v5).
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
    where purpose='response' and subject_hash=p_subject_hash and privacy_version in ('padel-research-privacy-v3','padel-research-privacy-v4','padel-research-privacy-v5'));
  update research_private.consent_evidence set withdrawn_at=coalesce(withdrawn_at,now()) where purpose=p_purpose and subject_hash=p_subject_hash;
  if p_purpose='response' then delete from research_private.survey_responses where idempotency_hash=p_subject_hash;
  else delete from research_private.survey_contacts where idempotency_hash=p_subject_hash; end if;
  return query select 'revoked'::text, v_notified;
end; $$;
revoke all on function public.research_withdraw(text,text,text) from public,anon,authenticated;
grant execute on function public.research_withdraw(text,text,text) to service_role;

-- Tetto email: conta le risposte notificate v3, v4 e v5.
-- Tetto globale alle email di notifica delle risposte (rilievo Codex security P2): al massimo 40 nelle ultime 24 ore,
-- così un invio automatizzato non satura info@ né la quota Resend condivisa con /contatti. Le risposte oltre il tetto
-- restano salvate e si leggono dal SQL Editor; solo l'email non parte.
create or replace function public.research_notification_allowed()
returns boolean language sql stable security invoker set search_path = pg_catalog, research_private as $$
  select count(*) <= 40 from research_private.consent_evidence
  where purpose = 'response' and privacy_version in ('padel-research-privacy-v3', 'padel-research-privacy-v4', 'padel-research-privacy-v5') and acquired_at > now() - interval '1 day';
$$;
revoke all on function public.research_notification_allowed() from public, anon, authenticated;
grant execute on function public.research_notification_allowed() to service_role;

-- Codici che hanno compilato: solo codice e giorno, 12 mesi come le risposte v5. Nessun legame con survey_responses.
create table research_private.invite_completions (
  code text primary key check (code ~ '^[0-9A-HJKMNP-TV-Z]{10}$'),
  completed_on date not null default (now() at time zone 'Europe/Rome')::date,
  -- Scadenza a granularità di giorno (mezzanotte italiana dopo 12 mesi): nessun orario che si possa accostare alle risposte.
  expires_at timestamptz not null default (((now() at time zone 'Europe/Rome')::date + interval '12 months 1 day') at time zone 'Europe/Rome')
);
alter table research_private.invite_completions enable row level security;
revoke all on research_private.invite_completions from public, anon, authenticated;
grant select, insert, delete on research_private.invite_completions to service_role;
comment on table research_private.invite_completions is 'Codici invito dei circoli che hanno compilato (team#195). Nessuna risposta, nessun recapito. 12 mesi.';

-- Circolo invitato (Davide 17/12): sul sito solo la spunta di ricontatto e il nome facoltativo. Email e telefono li ha
-- già il team nel foglio Contatti: il codice basta a ritrovare la riga. Il recapito resta separato dalle risposte.
alter table research_private.survey_contacts
  add column invite_code text check (invite_code ~ '^[0-9A-HJKMNP-TV-Z]{10}$'),
  drop constraint survey_contacts_channel_check,
  add constraint survey_contacts_channel_check check (email is not null or phone is not null or invite_code is not null);

create function public.research_mark_invite(p_code text)
returns boolean language plpgsql security invoker set search_path = pg_catalog, research_private as $$
declare
  v_rows integer;
begin
  if p_code is null or p_code !~ '^[0-9A-HJKMNP-TV-Z]{10}$' then raise exception 'invalid_invite'; end if;
  insert into research_private.invite_completions(code) values (p_code) on conflict (code) do nothing;
  get diagnostics v_rows = row_count;
  return v_rows = 1;
end; $$;

-- Stesse regole di research_submit_contact (consenso, revoca, idempotenza, limite per rete, 90 giorni), ma senza
-- email né telefono: solo codice, nome facoltativo e consenso al ricontatto per la ricerca.
create function public.research_submit_invite_contact(
  p_code text, p_contact_name text, p_privacy_version text,
  p_idempotency_hash text, p_payload_hash text, p_ip_hash text, p_age_band text
) returns table(code text, contact_id uuid)
language plpgsql security invoker set search_path = pg_catalog, research_private as $$
declare
  v_id uuid;
  v_existing_hash text;
begin
  if p_code is null or p_code !~ '^[0-9A-HJKMNP-TV-Z]{10}$' then raise exception 'invalid_invite'; end if;
  if p_age_band is distinct from '18_plus' or p_privacy_version is distinct from 'padel-research-privacy-v5' then raise exception 'invalid_consent'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_hash,0));
  if exists(select 1 from research_private.consent_evidence where purpose='contact' and subject_hash=p_idempotency_hash and withdrawn_at is not null) then
    return query select 'conflict'::text, null::uuid; return;
  end if;
  insert into research_private.survey_contacts
    (email, phone, contact_name, invite_code, research_contact, marketing_opt_in, privacy_version, idempotency_hash, payload_hash)
  values (null, null, nullif(trim(p_contact_name), ''), p_code, true, false, p_privacy_version, p_idempotency_hash, p_payload_hash)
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
end; $$;

revoke all on function public.research_mark_invite(text) from public, anon, authenticated;
revoke all on function public.research_submit_invite_contact(text,text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.research_mark_invite(text) to service_role;
grant execute on function public.research_submit_invite_contact(text,text,text,text,text,text,text) to service_role;

create or replace function public.research_delete_expired()
returns table(deleted_responses bigint,deleted_contacts bigint,deleted_rate_keys bigint)
language plpgsql security invoker set search_path=pg_catalog,research_private as $$
begin
  delete from research_private.survey_responses where expires_at<=now(); get diagnostics deleted_responses=row_count;
  delete from research_private.survey_contacts where expires_at<=now(); get diagnostics deleted_contacts=row_count;
  delete from research_private.survey_rate_limits where expires_at<=now(); get diagnostics deleted_rate_keys=row_count;
  delete from research_private.consent_evidence where expires_at<=now();
  delete from research_private.invite_completions where expires_at<=now();
  return next;
end; $$;

-- Export per Team Hub: aggiunge il codice del recapito e l'elenco dei codici che hanno compilato (senza date).
create or replace function public.research_club_contacts_for_hub()
returns jsonb
language sql
stable
security invoker
set search_path = pg_catalog, research_private
as $$
  select jsonb_build_object(
    'contacts', coalesce((select jsonb_agg(jsonb_build_object(
      'id', c.id, 'club_name', c.club_name, 'contact_name', c.contact_name, 'email', c.email, 'phone', c.phone,
      'acquired_at', c.acquired_at, 'invite_code', c.invite_code) order by c.acquired_at, c.id)
      from research_private.survey_contacts c
      where (c.club_name is not null or c.invite_code is not null) and c.research_contact and c.expires_at > now()), '[]'::jsonb),
    'completed_invites', coalesce((select jsonb_agg(i.code order by i.code)
      from research_private.invite_completions i where i.expires_at > now()), '[]'::jsonb),
    'generated_at', now());
$$;
revoke all on function public.research_club_contacts_for_hub() from public, anon, authenticated;
grant execute on function public.research_club_contacts_for_hub() to service_role;
