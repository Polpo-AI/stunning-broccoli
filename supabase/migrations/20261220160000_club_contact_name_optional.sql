-- Ricontatto circoli senza invito: il nome del referente diventa facoltativo, resta obbligatorio il nome del circolo.
-- Stessa firma e stessi permessi: si ridefinisce solo il controllo sui campi. Compatibile con il codice attuale,
-- che manda sempre il nome, quindi va applicata PRIMA del merge del codice che lo rende facoltativo.
create or replace function public.research_submit_club_contact(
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
  if nullif(trim(p_club_name), '') is null then
    raise exception 'missing_club_contact_fields';
  end if;
  select * into strict receipt from public.research_submit_contact(
    p_email, p_phone, nullif(trim(p_contact_name), ''), p_research_contact, p_marketing_opt_in,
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
