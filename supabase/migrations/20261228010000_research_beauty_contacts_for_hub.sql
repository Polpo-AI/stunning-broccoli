-- Export per Team Hub della survey beauty (foglio «Contatti beauty - Invii e chiamate»), gemello di quello dei circoli.
-- Solo aggiunte: una funzione nuova, nessun dato toccato. Mai le risposte: solo recapiti con consenso e codici compilati.
create function public.research_beauty_contacts_for_hub()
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
      where (c.club_name is not null or c.invite_code is not null) and c.research_contact and c.expires_at > now()
        and c.privacy_version = 'beauty-research-privacy-v1'), '[]'::jsonb),
    'completed_invites', coalesce((select jsonb_agg(i.code order by i.code)
      from research_private.invite_completions i where i.expires_at > now() and i.survey = 'beauty'), '[]'::jsonb),
    'generated_at', now());
$$;
revoke all on function public.research_beauty_contacts_for_hub() from public, anon, authenticated;
grant execute on function public.research_beauty_contacts_for_hub() to service_role;
