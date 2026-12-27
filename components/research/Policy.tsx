import Link from 'next/link';
import type { ReactNode } from 'react';

export type PolicySection = { id: string; title: string; body: ReactNode };
type PolicyProps = { eyebrow: string; heading: ReactNode; lead: string; summary: ReactNode; version: string; sections: PolicySection[]; closing: ReactNode; footer: string };

/** Impaginazione comune alle informative delle ricerche (padel e beauty): i testi arrivano dalle pagine. */
export default function Policy({ eyebrow, heading, lead, summary, version, sections, closing, footer }: PolicyProps) {
  return <main className="research research-policy research-policy-designed">
    <div className="research-orbit" aria-hidden="true" />
    <div className="research-shell research-policy-shell">
      <div className="research-policy-top"><Link className="research-policy-back" href="/">← Torna a Polpo AI</Link><span>POLPO AI <i>·</i> PRIVACY</span></div>
      <header className="research-policy-hero">
        <p className="research-eyebrow">{eyebrow}</p>
        <h1>{heading}</h1>
        <p className="research-policy-lead">{lead}</p>
        <div className="research-policy-status"><span aria-hidden="true">PRIVACY</span><p><strong>Partecipazione facoltativa e consenso revocabile.</strong> Nessun marketing. Risposte e recapiti separati.</p></div>
        <aside className="research-policy-summary" aria-label="Informazioni in breve">{summary}</aside>
        <p className="research-policy-version">{version}</p>
      </header>

      <div className="research-policy-grid">
        <nav className="research-policy-index" aria-label="Indice dell’informativa"><p>IN QUESTA PAGINA</p>{sections.map(section => <a key={section.id} href={`#${section.id}`}>{section.title}</a>)}<a href="#approvazione">Contatti e revoca</a></nav>
        <div className="research-policy-content">{sections.map((section, index) => <section id={section.id} key={section.id} className="research-policy-section"><span className="research-policy-number">{String(index + 1).padStart(2, '0')}</span><div><h2>{section.title}</h2>{section.body}</div></section>)}
          <section id="approvazione" className="research-policy-section research-policy-final"><span className="research-policy-number">{String(sections.length + 1).padStart(2, '0')}</span><div>{closing}</div></section>
        </div>
      </div>
      <footer className="research-policy-footer"><span>{footer}</span><Link href="/">Torna al sito Polpo AI ↑</Link></footer>
    </div>
  </main>;
}
