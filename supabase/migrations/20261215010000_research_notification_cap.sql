-- Tetto globale alle email di notifica delle risposte (rilievo Codex security P2): al massimo 40 nelle ultime 24 ore,
-- così un invio automatizzato non satura info@ né la quota Resend condivisa con /contatti. Le risposte oltre il tetto
-- restano salvate e si leggono dal SQL Editor; solo l'email non parte.
create or replace function public.research_notification_allowed()
returns boolean language sql stable security invoker set search_path = pg_catalog, research_private as $$
  select count(*) <= 40 from research_private.consent_evidence
  where purpose = 'response' and privacy_version = 'padel-research-privacy-v3' and acquired_at > now() - interval '1 day';
$$;
revoke all on function public.research_notification_allowed() from public, anon, authenticated;
grant execute on function public.research_notification_allowed() to service_role;
