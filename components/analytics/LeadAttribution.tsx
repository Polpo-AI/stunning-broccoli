'use client';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { noteNavigation } from '@/lib/consultation/attribution';

/**
 * Ricorda in memoria da dove è iniziata la visita, per allegarlo a un'eventuale richiesta da /contatti.
 * Niente cookie, storage o invii: senza modulo inviato questi dati non escono dal browser.
 */
export default function LeadAttribution() {
  const pathname = usePathname();
  useEffect(() => { noteNavigation(window.location.href, document.referrer); }, [pathname]);
  return null;
}
