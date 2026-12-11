# Polpo AI — proposta immersiva 3D

Branch: `codex/polpo-immersive-3d`.
Base: `35c6d5d0da95526d0a3184908eaa8b1b9a2f228e` (`main`).

## Direzione visiva

Home editoriale in nero, carta chiara, lilla e verde acido. Il polpo è una
scultura WebGL: otto braccia articolate, ventose modellate, riflessi di studio
e un leggero movimento che segue il puntatore. Il poster iniziale è un render
della stessa scultura. Navigazione, footer e pagine pubbliche di approfondimento
proseguono questa direzione visiva.

I testi descrivono assistenti AI, automazioni operative e integrazioni su misura.
Le cinque simulazioni di settore riusano i contenuti già presenti nel sito e
restano esplicitamente illustrative. I passaggi avanzano su richiesta.

## Architettura e accessibilità

- `app/page.tsx` e `Experience.tsx` mantengono contenuto e metadati renderizzati
  sul server. `HeroScene` e `SectorExplorer` sono le isole interattive.
- Three.js viene caricato dinamicamente. La geometria e l'illuminazione sono
  generate localmente; il modello non dipende da servizi o texture esterni.
- La scena interrompe l'animazione quando è fuori schermo, la scheda è nascosta,
  l'utente preme pausa o il dispositivo richiede movimento ridotto.
- Il rapporto dei pixel è limitato a 1,5 su desktop e 1,25 nella configurazione
  compatta. Un errore WebGL ripristina il poster; i collegamenti restano utilizzabili.
- Il selettore dei settori supporta frecce, Home/End e controlli touch. Senza
  JavaScript, ogni scenario espone richiesta, elaborazione, azione e risultato.
- Il contatto continua verso `/contatti`. Le ancore storiche `#soluzioni`,
  `#settori`, `#metodo` e `#contatti` sono conservate.
- La logica di consenso, raccolta dati e percorsi riservati è quella esistente.
  I due pulsanti del banner cookie mantengono lo stesso peso visivo.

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

I test aggiuntivi esercitano geometrie, indici, articolazioni, deformazioni e
rilascio delle risorse nelle configurazioni desktop e mobile. La verifica del
rendering deve comprendere pausa/ripresa, movimento ridotto, assenza e perdita
del contesto WebGL, navigazione da tastiera, larghezze mobili e contenuto senza JS.

Le prove automatiche e i renderer software non equivalgono a una misura delle
prestazioni su uno smartphone fisico. La proposta è destinata all'anteprima
del branch; il rilascio del sito principale richiede la decisione del proprietario.
