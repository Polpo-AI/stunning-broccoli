-- Team Hub #195 (ok di Davide in chat del 17/12/2026): Team Hub aggiorna da solo il foglio «Contatti» dei circoli con i
-- recapiti lasciati nella ricerca. Si espongono SOLO i recapiti dei circoli con consenso di ricontatto per la ricerca
-- attivo e non scaduto, e solo i campi necessari all'abbinamento. Niente risposte, niente marketing, niente hash.
-- Una revoca (research_withdraw cancella la riga) o una scadenza fanno sparire il recapito dall'elenco.
create or replace function public.research_club_contacts_for_hub()
returns jsonb
language sql
stable
security invoker
set search_path = pg_catalog, research_private
as $$
  select jsonb_build_object(
    'contacts', coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'club_name', c.club_name, 'contact_name', c.contact_name, 'email', c.email, 'phone', c.phone,
      'acquired_at', c.acquired_at) order by c.acquired_at, c.id), '[]'::jsonb),
    'generated_at', now())
  from research_private.survey_contacts c
  where c.club_name is not null and c.research_contact and c.expires_at > now();
$$;

revoke all on function public.research_club_contacts_for_hub() from public, anon, authenticated;
grant execute on function public.research_club_contacts_for_hub() to service_role;
