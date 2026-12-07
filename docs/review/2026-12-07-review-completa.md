# Review completa di main — 7 dicembre 2026

PR di sola documentazione: serve ad attivare una review Codex dell'intero codice su `main` (SHA `e2d8f31`), non solo del diff. Da non unire se non serve tenere traccia della richiesta.

## Cosa rivedere

Tutto il repository a `e2d8f31`, con le priorità di `AGENTS.md`:

1. Privacy e consenso: `lib/analytics.ts`, `components/analytics/`, `middleware.ts`, `app/cookie`, `app/privacy`.
2. Nessun dato personale negli eventi GA4/Clarity/Vercel Analytics, inclusi `cta_url`, `link_url`, `link_text`, `section_name` e la `page_location` automatica di GA4.
3. Percorsi riservati `/ricerca`, `/contatti/prova`: niente tracker, CSP.
4. Flusso consulenza `/contatti` → `app/api/consultation` → coda Supabase (`supabase/migrations`) → HubSpot/Resend: idempotenza, errori, segreti lato client.
5. Survey `/ricerca/*` e `app/api/research/*`: consenso, revoca, conservazione.
6. SEO: `app/layout.tsx`, `app/sitemap.ts`, `app/robots.ts`, `lib/site-index.ts`, canonical e `noindex`.
7. Dipendenze inutilizzate o a rischio in `package.json` (es. `@netlify/plugin-nextjs`, `netlify.toml` con deploy su Vercel).

## Stato verificato prima della review

`npm ci`, `typecheck`, `lint`, `test:analytics` (9), `test:consultation` (54), `test:research` (26) e `build` verdi su Node 22. In produzione: nessuna richiesta a Google o Clarity prima del consenso; dopo "Accetta" partono GA4 `G-PCBG858X6H` e Clarity; dopo "Rifiuta" dal footer i cookie `_ga*`/`_cl*` spariscono e la pagina si ricarica senza tracker.
