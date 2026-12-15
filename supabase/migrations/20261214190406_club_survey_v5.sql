-- Preserve historical response versions and the existing player and contact RPCs.
alter table research_private.survey_responses
  drop constraint survey_responses_survey_version_check,
  drop constraint survey_responses_texts_players_only,
  add constraint survey_responses_survey_version_check check (
    survey_version in ('padel-surveys-v2', 'padel-surveys-v4', 'padel-players-v5')
    or (survey_version = 'padel-clubs-v5' and survey_type = 'circoli')
  ),
  add constraint survey_responses_texts_audience_check check (
    answer_texts is null or survey_type = 'giocatori' or survey_version = 'padel-clubs-v5'
  );

alter table research_private.survey_contacts
  add column club_name text check (char_length(club_name) between 1 and 120),
  add column preferred_time text check (char_length(preferred_time) between 1 and 80);

create function public.research_submit_club_contact(
  p_email text, p_phone text, p_contact_name text, p_research_contact boolean,
  p_marketing_opt_in boolean, p_privacy_version text, p_idempotency_hash text,
  p_payload_hash text, p_ip_hash text, p_age_band text,
  p_club_name text, p_preferred_time text
) returns table(code text, contact_id uuid)
language plpgsql security invoker set search_path = pg_catalog, research_private
as $$
declare
  receipt record;
begin
  if nullif(trim(p_club_name), '') is null or nullif(trim(p_contact_name), '') is null then
    raise exception 'missing_club_contact_fields';
  end if;
  select * into strict receipt from public.research_submit_contact(
    p_email, p_phone, p_contact_name, p_research_contact, p_marketing_opt_in,
    p_privacy_version, p_idempotency_hash, p_payload_hash, p_ip_hash, p_age_band
  );
  if receipt.code = 'accepted' then
    update research_private.survey_contacts
    set club_name = p_club_name, preferred_time = p_preferred_time
    where id = receipt.contact_id;
  end if;
  return query select receipt.code, receipt.contact_id;
end;
$$;

revoke all on function public.research_submit_club_contact(text,text,text,boolean,boolean,text,text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.research_submit_club_contact(text,text,text,boolean,boolean,text,text,text,text,text,text,text) to service_role;
