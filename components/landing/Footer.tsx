import Link from 'next/link';
import PolpoIcon from './PolpoIcon';
import CookiePreferencesButton from '@/components/analytics/CookiePreferencesButton';
/* Link fissi alle pagine di dettaglio (slug in components/inner/content.ts):
   non importiamo content.ts perché il footer è nel bundle client. */
const detailLinks = [
  ['/chatbot-whatsapp-prenotazioni', 'Chatbot WhatsApp'],
  ['/agenti-ai', 'Agenti AI'],
  ['/chatbot-whatsapp-prenotazioni-padel', 'Circoli di padel'],
  ['/chatbot-whatsapp-prenotazioni-palestre', 'Palestre'],
  ['/chatbot-whatsapp-prenotazioni-centri-estetici', 'Centri estetici'],
  ['/chatbot-whatsapp-prenotazioni-ristoranti', 'Ristoranti'],
  ['/chatbot-whatsapp-prenotazioni-studi-medici', 'Studi medici'],
  ['/chatbot-whatsapp-prenotazioni-hotel-bb', 'Hotel e B&B'],
] as const;
export default function Footer() { return <footer className="a-footer"><Link className="a-logo" href="/">Polpo<span>AI</span></Link><p>Automazioni AI per le PMI.<br />Il lavoro prende una nuova forma.</p><nav aria-label="Pagine Polpo"><Link href="/soluzioni">Soluzioni</Link><Link href="/settori">Settori</Link><Link href="/metodo">Metodo</Link><Link href="/contatti">Contatti</Link><Link href="/ricerca/informativa">Informativa ricerca Padel</Link><Link href="/cookie">Cookie policy</Link><CookiePreferencesButton className="cookie-preferences" /></nav><nav aria-label="Soluzioni e settori" className="a-footer-sectors">{detailLinks.map(([href, label]) => <Link key={href} href={href}>{label}</Link>)}</nav><a href="mailto:info@polpo-ai.com">info@polpo-ai.com <PolpoIcon name="outward" /></a><p className="a-footer-legal">Polpo è un servizio di TECNODOMUS360 S.R.L.S. – Via Madrid 38, 04011 Aprilia (LT) – P.IVA 03395620598 – REA LT-339463</p><small>© {new Date().getFullYear()} Polpo AI</small></footer>; }
