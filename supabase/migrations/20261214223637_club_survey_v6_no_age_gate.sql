-- Club v6 collects no age in the survey. Optional adult callbacks use the existing contact flow.
alter table research_private.consent_evidence
  drop constraint consent_evidence_age_band_check,
  add constraint consent_evidence_age_band_check check (
    age_band in ('14_17', '18_plus') or (purpose = 'response' and age_band = 'not_collected')
  );

alter table research_private.survey_responses
  drop constraint survey_responses_survey_version_check,
  drop constraint survey_responses_texts_audience_check,
  add constraint survey_responses_survey_version_check check (
    survey_version in ('padel-surveys-v2', 'padel-surveys-v4', 'padel-players-v5')
    or (survey_version in ('padel-clubs-v5', 'padel-clubs-v6') and survey_type = 'circoli')
  ),
  add constraint survey_responses_texts_audience_check check (
    answer_texts is null or survey_type = 'giocatori' or survey_version in ('padel-clubs-v5', 'padel-clubs-v6')
  );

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
  if p_privacy_version is distinct from 'padel-research-privacy-v2' then raise exception 'invalid_consent'; end if;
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
  insert into research_private.consent_evidence(purpose,subject_hash,privacy_version,age_band) values ('response',p_idempotency_hash,p_privacy_version,p_age_band);
  return query select 'accepted'::text, v_id;
end;
$$;
