import Link from 'next/link';
import { ArrowDown, ArrowRight, ArrowUpRight } from 'lucide-react';
import HeroScene from './HeroScene';
import SectorExplorer from './SectorExplorer';
import SolutionDrawing from './SolutionDrawing';

const solutions = [
  {
    title: 'Assistenti AI',
    summary: 'Un appuntamento da fissare, una domanda su WhatsApp. L’assistente raccoglie i dettagli e coinvolge il tuo team quando serve.',
    href: '/chatbot-whatsapp-prenotazioni',
  },
  {
    title: 'Automazioni operative',
    summary: 'Dalle email ai documenti, affidiamo al software i passaggi ricorrenti. Decidi tu quali informazioni e azioni richiedono una verifica.',
    href: '/agenti-ai',
  },
  {
    title: 'Integrazioni intelligenti',
    summary: 'Calendario, CRM e gestionale possono condividere i dati di una richiesta. Partiamo dagli strumenti che usi e verifichiamo come collegarli.',
    href: '/soluzioni',
  },
] as const;

const method = [
  ['Ascoltiamo.', 'Ci racconti un’attività che ti porta via tempo. Ricostruiamo ogni passaggio, insieme a chi la svolge.'],
  ['Disegniamo.', 'Verifichiamo accessi e strumenti. Concordiamo il flusso, le eccezioni e le decisioni che restano al tuo team.'],
  ['Costruiamo.', 'Realizziamo l’assistente o l’automazione, collegandolo agli strumenti previsti nel progetto.'],
  ['Verifichiamo.', 'Proviamo il flusso su casi concordati. Vediamo insieme dove funziona e cosa affinare prima di estenderlo.'],
] as const;

function SectionLabel({ index, children }: { index: string; children: string }) {
  return (
    <p className="px-label px-section-label">
      <span className="px-index" aria-hidden="true">{index}</span>{children}
    </p>
  );
}

export default function Experience() {
  return (
    <div className="polpo-experience">
      <section className="px-hero" aria-labelledby="hero-title">
        <div className="px-wrap px-hero-layout">
          <div className="px-hero-copy">
            <p className="px-label px-kicker"><span className="px-kicker-line" aria-hidden="true" />Automazioni AI su misura</p>
            <h1 id="hero-title">Meno caos.<br /><em>Più tempo.</em></h1>
            <p className="px-lead">Otto braccia per il lavoro ripetitivo. Progettiamo assistenti AI e automazioni che collegano persone, messaggi e strumenti della tua impresa.</p>
            <div className="px-hero-actions">
              <Link className="px-button" href="/contatti">Richiedi l’analisi gratuita <ArrowUpRight aria-hidden="true" /></Link>
              <a className="px-inline" href="#settori">Guarda un esempio <ArrowRight aria-hidden="true" /></a>
            </div>
          </div>
          <HeroScene />
        </div>
        <div className="px-wrap px-hero-footer">
          <a className="px-scroll px-label" href="#soluzioni"><ArrowDown aria-hidden="true" />Esplora le soluzioni</a>
          <span className="px-label px-figure-caption" aria-hidden="true">Fig. 01 <i /> Studio di Polpo</span>
        </div>
      </section>

      <section className="px-solutions" id="soluzioni" aria-labelledby="solutions-title">
        <div className="px-wrap px-section-inner">
          <SectionLabel index="01">Soluzioni</SectionLabel>
          <div className="px-heading-row">
            <h2 id="solutions-title">Dove entra Polpo.</h2>
            <p>Un messaggio in attesa, un dato da ricopiare, due strumenti scollegati. Da quale passaggio vuoi partire?</p>
          </div>
          <ol className="px-solution-list">
            {solutions.map((solution, index) => (
              <li key={solution.href}>
                <Link className="px-solution" href={solution.href} aria-labelledby={`solution-${index}`} aria-describedby={`solution-description-${index}`}>
                  <span className="px-solution-figure" aria-hidden="true"><SolutionDrawing index={index} /></span>
                  <h3 id={`solution-${index}`}>{solution.title}</h3>
                  <p id={`solution-description-${index}`}>{solution.summary}</p>
                  <span className="px-row-arrow" aria-hidden="true"><ArrowUpRight /></span>
                </Link>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="px-sectors" id="settori" aria-labelledby="sectors-title">
        <div className="px-wrap px-section-inner">
          <SectionLabel index="02">Settori</SectionLabel>
          <div className="px-heading-row">
            <h2 id="sectors-title">Polpo in azione<span>.</span></h2>
            <p>Scegli il tuo settore e segui una richiesta, dal primo messaggio al prossimo passo.</p>
          </div>
          <SectorExplorer />
        </div>
      </section>

      <section className="px-method" id="metodo" aria-labelledby="method-title">
        <div className="px-wrap px-section-inner">
          <SectionLabel index="03">Metodo</SectionLabel>
          <div className="px-method-layout">
            <div className="px-method-intro">
              <h2 id="method-title">Partiamo dal<br />tuo lavoro.</h2>
              <p>Il progetto comincia con un processo che conosci bene. Lo seguiamo dall’inizio alla fine, una decisione alla volta.</p>
              <Link className="px-inline" href="/metodo">Il nostro metodo <ArrowUpRight aria-hidden="true" /></Link>
            </div>
            <ol className="px-method-list">
              {method.map(([title, summary], index) => (
                <li key={title}>
                  <span className="px-method-number" aria-hidden="true">0{index + 1}</span>
                  <div><h3>{title}</h3><p>{summary}</p></div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section className="px-contact" id="contatti" aria-labelledby="contact-title">
        <div className="px-wrap px-section-inner">
          <SectionLabel index="04">Contatti</SectionLabel>
          <div className="px-contact-layout">
            <div>
              <h2 id="contact-title">E tu, cosa<br /><em>delegheresti?</em></h2>
              <p>Raccontaci il passaggio che ti rallenta. Nell’analisi gratuita valutiamo insieme se e come automatizzarlo.</p>
              <Link className="px-button" href="/contatti">Parliamo del tuo progetto <ArrowUpRight aria-hidden="true" /></Link>
            </div>
            <div className="px-contact-art" aria-hidden="true">
              <svg viewBox="0 0 400 400" fill="none" focusable="false">
                {Array.from({ length: 8 }, (_, index) => (
                  <g key={index} transform={`rotate(${index * 45} 200 200)`}>
                    <path d="M200 205C204 166 248 154 281 124C312 95 305 51 272 45C258 42 247 47 240 57" />
                    <path d="M200 202C200 161 237 143 272 117C303 93 300 58 273 53" />
                  </g>
                ))}
                <circle cx="200" cy="200" r="8" />
              </svg>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
