import Link from 'next/link';
import { ArrowDownRight, ArrowUpRight, Plus } from 'lucide-react';
import { scenarios } from '@/components/landing/homepage-scenarios';
import ScrollJourney from './ScrollJourney';

const services = [
  { title: 'Assistenti WhatsApp', verb: 'Conversazioni', text: 'Una persona scrive per un appuntamento. L’assistente raccoglie giorno, orario e preferenze, risponde con le informazioni approvate e passa al team le richieste particolari.', href: '/chatbot-whatsapp-prenotazioni', link: 'Scopri gli assistenti AI' },
  { title: 'Automazioni operative', verb: 'Processi', text: 'Un documento arriva per email. L’automazione estrae i dati utili e prepara l’inserimento nel gestionale. Concordiamo quali passaggi richiedono un controllo umano.', href: '/agenti-ai', link: 'Esplora gli agenti AI' },
  { title: 'Sistemi collegati', verb: 'Integrazioni', text: 'Una richiesta può aggiornare il CRM e creare un’attività per il team. Verifichiamo gli accessi e le funzioni di calendari, fogli di calcolo e gestionali già in uso.', href: '/soluzioni', link: 'Vedi le soluzioni' },
] as const;

const method = [
  ['Ascolto', 'Seguiamo un’attività con chi la svolge e individuiamo il passaggio che la rallenta.'],
  ['Progetto', 'Verifichiamo strumenti, accessi e fattibilità. Definiamo insieme le regole del flusso.'],
  ['Sviluppo', 'Costruiamo l’assistente o l’automazione e colleghiamo gli strumenti concordati.'],
  ['Verifica', 'Proviamo casi reali con il tuo team e affiniamo i passaggi prima di estenderli.'],
] as const;

export default function Experience() {
  return (
    <div className="polpo-experience">
      <ScrollJourney />
      <section id="soluzioni" tabIndex={-1} className="pj-services pj-wrap" aria-labelledby="solutions-title">
        <p className="pj-section-label"><span />Soluzioni</p>
        <div className="pj-services-header">
          <h2 id="solutions-title">Cosa<br />{' '}<em>costruiamo.</em></h2>
          <p>Un’assistenza che parte da un messaggio, un’operazione che torna ogni mattina, due strumenti che devono parlarsi. Tre punti da cui iniziare.</p>
        </div>
        <div className="pj-service-list">
          {services.map((service, index) => (
            <details key={service.href} className="pj-service" open={index === 0}>
              <summary>
                <span className="pj-service-number" aria-hidden="true">0{index + 1}</span>
                <h3>{service.title}</h3>
                <span className="pj-service-verb" aria-hidden="true">{service.verb}</span>
                <span className="pj-service-plus" aria-hidden="true"><Plus /></span>
              </summary>
              <div className="pj-service-detail"><p>{service.text}</p><Link className="pj-link" href={service.href}>{service.link} <ArrowUpRight aria-hidden="true" /></Link></div>
            </details>
          ))}
        </div>
      </section>
      <section id="settori" className="pj-sectors pj-wrap" aria-labelledby="sectors-title">
        <div className="pj-sector-head"><p className="pj-section-label"><span />Settori</p><h2 id="sectors-title">Nel tuo <em>mondo.</em></h2></div>
        <ul className="pj-sector-links">
          {scenarios.map(scenario => (
            <li key={scenario.id}><Link href={scenario.href}><span>{scenario.name}</span><ArrowUpRight aria-hidden="true" /></Link></li>
          ))}
        </ul>
      </section>
      <section id="metodo" className="pj-method pj-wrap" aria-labelledby="method-title">
        <div className="pj-method-head"><p className="pj-section-label"><span />Metodo</p><h2 id="method-title">Dal primo confronto<br />{' '}alla <em>prova sul campo.</em></h2><Link className="pj-link" href="/metodo">Come lavoriamo <ArrowUpRight aria-hidden="true" /></Link></div>
        <ol className="pj-method-list">{method.map(([title, copy], index) => <li key={title}><span className="pj-method-number" aria-hidden="true">0{index + 1}</span><h3>{title}</h3><p>{copy}</p></li>)}</ol>
      </section>
      <section id="contatti" className="pj-contact pj-wrap" aria-labelledby="contact-title">
        <p className="pj-section-label"><span />Analisi gratuita</p>
        <Link className="pj-contact-link" href="/contatti" aria-labelledby="contact-title">
          <h2 id="contact-title">Cosa ti<br />{' '}<em>rallenta?</em></h2>
          <ArrowDownRight className="pj-contact-arrow" aria-hidden="true" />
        </Link>
        <div className="pj-contact-foot"><p>Raccontaci un’attività che fai a mano. Valutiamo insieme se e come automatizzarla.</p><Link className="pj-link" href="/contatti">Richiedi l’analisi gratuita <ArrowUpRight aria-hidden="true" /></Link></div>
      </section>
    </div>
  );
}
