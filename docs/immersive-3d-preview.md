# Polpo AI — proposta di scorrimento immersivo

Branch: `codex/polpo-immersive-3d`.
Base del progetto: `35c6d5d0da95526d0a3184908eaa8b1b9a2f228e` (`main`).
La prima proposta con mascotte (`ba2f0720`) è stata respinta dal proprietario.
Questa revisione sostituisce quel concept con un percorso guidato dallo scroll.

## Direzione visiva

Nero, avorio e corallo, grande tipografia e una composizione a schermo intero.
Lo scorrimento attraversa quattro momenti: richieste separate, passaggio fra
strumenti, azioni collegate e tempo restituito al lavoro delle persone.
Trentasei lastre tipografiche e tredici cornici formano un ambiente continuo:
la camera lo attraversa, gli oggetti si dispongono nello spazio e il fondale
passa dal nero all’avorio. Ogni posa deriva dallo stesso progresso di scroll;
scorrere indietro ricostruisce la sequenza.

Il sito descrive assistenti AI, automazioni e integrazioni su misura. Il percorso
è una rappresentazione illustrativa, non un’interfaccia operativa né una
promessa che ogni integrazione sia già disponibile. Dopo l’esperienza sono
accessibili servizi, cinque settori, metodo e contatti.

## Implementazione

- `Experience.tsx` mantiene sul server sezioni editoriali e collegamenti.
- `ScrollJourney.tsx` usa lo scorrimento nativo e un contenitore sticky. Un
  unico progresso aggiorna camera e testo. Non intercetta la rotella e non
  sostituisce lo scroll del browser.
- `ScrollWorld.tsx` carica dinamicamente il renderer Three.js. Interrompe il
  ciclo quando il mondo non è visibile o la scheda è nascosta; a scroll fermo
  non ridisegna la scena.
- `scroll-math.ts` definisce le pose della camera. `scroll-world.ts` costruisce
  le geometrie e le loro trasformazioni; `scroll-world-print.ts` genera le
  texture tipografiche nel browser, senza servizi o immagini esterne.
- Il rapporto dei pixel è limitato a 1,5 su desktop e 1,25 su schermi compatti
  o dispositivi con puntatore touch. Geometrie, materiali, texture e buffer
  vengono rilasciati allo smontaggio.
- `CSSWorld.tsx` e il relativo CSS module offrono una scena prospettica
  alternativa per i browser che disabilitano WebGL, senza caricare texture
  o modelli. Il ciclo si ferma fuori schermo e a scheda nascosta.
- I file e il poster della mascotte della prima proposta sono rimossi.

## Accessibilità e comportamento

Senza JavaScript o con preferenza di movimento ridotto, i quattro capitoli
si leggono nel normale flusso della pagina. Se WebGL non è disponibile,
`CSSWorld` anima una versione leggera del percorso con prospettiva e
trasformazioni CSS, usando lo stesso progresso dei titoli. Anche questa
versione si può convertire in lettura statica con «Riduci movimento».
L’alternativa non lascia un contenitore alto e vuoto al posto della scena.
Sono presenti i comandi «Riduci movimento» e «Salta l’esperienza».
I servizi usano disclosure HTML native e i settori sono collegamenti reali.

Le ancore `#soluzioni`, `#settori`, `#metodo`, `#contatti` e `#main-content`
restano disponibili. I salti interni usano Next Link per conservare la cronologia del router anche
dopo una visita ai contatti e il comando Indietro. Il modulo `/contatti`, gli
endpoint, la logica di consenso
e la protezione dei percorsi riservati non sono modificati. I due pulsanti del
banner cookie hanno lo stesso trattamento visivo.

## Verifica riproducibile

```bash
npm ci --no-audit --no-fund
npm run typecheck
npm run lint
npm run test:analytics
npm run test:consultation
npm run test:research
npm run test:experience
NEXT_TELEMETRY_DISABLED=1 npm run build
```

I test dell’esperienza esercitano progresso, estremi e input non finiti,
validità delle pose e reversibilità su differenti proporzioni dello schermo.
Lo script `scripts/qa-scroll-experience.cjs` richiede un’installazione Playwright
esterna e una build già avviata su localhost. Le variabili `POLPO_QA_URL`,
`POLPO_PLAYWRIGHT_MODULE`, `POLPO_QA_CHROMIUM` e `POLPO_QA_OUTPUT` selezionano
server, modulo, eseguibile e cartella dei risultati. Le richieste esterne
vengono bloccate durante questa prova isolata.

La verifica visiva comprende posizioni intermedie, scorrimento continuo e
inverso, desktop e telefono, alternative statiche, tastiera, consenso e pagine
pubbliche. Il renderer software non misura le prestazioni di uno smartphone
fisico. Il risultato resta una proposta sul branch dedicato; non costituisce
un rilascio del sito principale.
