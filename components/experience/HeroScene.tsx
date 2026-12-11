'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { CalendarDays, MessageCircle, Pause, Play } from 'lucide-react';
import PolpoPoster from './PolpoPoster';

const PolpoScene = dynamic(() => import('./PolpoScene'), { ssr: false });

export default function HeroScene() {
  const [reducedMotion, setReducedMotion] = useState(true);
  const [userPaused, setUserPaused] = useState(false);
  const paused = reducedMotion || userPaused;

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updatePreference = () => {
      setReducedMotion(preference.matches);
    };
    updatePreference();
    preference.addEventListener('change', updatePreference);
    return () => preference.removeEventListener('change', updatePreference);
  }, []);

  return (
    <div className="px-theatre" role="group" aria-label="Polpo, la mascotte di Polpo AI" data-motion={paused ? 'paused' : 'active'}>
      <div className="px-scene-chart" aria-hidden="true">
        <svg viewBox="0 0 640 560" preserveAspectRatio="none" fill="none" focusable="false">
          <ellipse cx="329" cy="285" rx="264" ry="147" transform="rotate(-22 329 285)" />
          <ellipse cx="329" cy="285" rx="236" ry="205" strokeDasharray="1 8" />
          <path d="M52 157h6m-3-3v6m500 221h6m-3-3v6M112 429h8m-4-4v8m361-379h6m-3-3v6" />
          <circle cx="98" cy="326" r="3" /><circle cx="546" cy="134" r="2" /><circle cx="363" cy="482" r="2" />
        </svg>
      </div>
      <PolpoScene className="px-hero-canvas" paused={paused} />
      <div className="px-poster" aria-hidden="true"><PolpoPoster /></div>
      <div className="px-specimen-chat px-specimen-request" aria-hidden="true">
        <span className="px-specimen-icon"><MessageCircle /></span>
        <div><small>Esempio · WhatsApp</small><span>C’è posto domani?</span></div>
      </div>
      <div className="px-specimen-chat px-specimen-reply" aria-hidden="true">
        <span className="px-specimen-icon"><CalendarDays /></span>
        <div><small>Assistente AI</small><span>Controllo l’agenda.</span></div>
      </div>
      <button className="px-motion-control" type="button" aria-label={reducedMotion ? 'Modello 3D con movimento ridotto' : 'Animazione del modello 3D'} aria-pressed={!paused} disabled={reducedMotion} title={reducedMotion ? 'Movimento ridotto nelle preferenze del dispositivo' : undefined} onClick={() => setUserPaused(value => !value)}>
        {paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
        <span>{reducedMotion ? 'Movimento ridotto' : paused ? 'Anima il modello' : 'Metti in pausa'}</span>
      </button>
    </div>
  );
}
