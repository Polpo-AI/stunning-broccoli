import type { Metadata, Viewport } from 'next';
import Experience from '@/components/experience/Experience';
import './experience.css';

const title = 'Polpo AI — Automazioni AI su misura per le imprese';
const description = 'Progettiamo assistenti WhatsApp, automazioni operative e integrazioni su misura per le imprese. Raccontaci il tuo processo e richiedi un’analisi gratuita.';

export const viewport: Viewport = { themeColor: '#030b1a' };

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  openGraph: { title, description, url: 'https://polpo-ai.com' },
  twitter: { card: 'summary_large_image', title, description },
};

export default function Home() {
  return <Experience />;
}
