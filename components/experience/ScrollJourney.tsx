'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowDownRight, Minus, Plus } from 'lucide-react';
import CSSWorld from './CSSWorld';

const ScrollWorld = dynamic(() => import('./ScrollWorld'), { ssr: false });

const chapters = [
  { name: 'Richieste', title: <>Il lavoro<br />{' '}cambia <em>forma</em><b>.</b></>, copy: 'Progettiamo assistenti AI e automazioni su misura per le imprese. A partire dal lavoro che oggi fai a mano.' },
  { name: 'Connessioni', title: <>Tutto passa<br />{' '}da <em>qui</em><b>.</b></>, copy: 'Un messaggio su WhatsApp. Un orario da controllare. Una richiesta passa di mano e cambia strumento.' },
  { name: 'Azioni', title: <>Ogni cosa<br />{' '}al suo <em>posto</em><b>.</b></>, copy: 'L’assistente raccoglie i dettagli. Il calendario restituisce una disponibilità. Il team riceve una proposta da verificare.' },
  { name: 'Tempo', title: <>Il tempo<br />{' '}torna <em>tuo</em><b>.</b></>, copy: 'Quando i passaggi ripetitivi si collegano, puoi tornare alle persone e alle decisioni che richiedono la tua attenzione.' },
] as const;

// The intervals match camera cuts and the dark-to-paper lighting change in ScrollWorld.
const cues = [
  { start: 0, in: 0, out: .117, end: .218, direction: -1 },
  { start: .215, in: .274, out: .376, end: .468, direction: 1 },
  { start: .455, in: .514, out: .691, end: .782, direction: -1 },
  { start: .852, in: .917, out: 1, end: 1, direction: 1 },
] as const;

function clamp(value: number) { return Math.min(1, Math.max(0, value)); }
function ease(value: number) { const t = clamp(value); return t * t * (3 - 2 * t); }
function chapterAt(progress: number) { return progress < .215 ? 0 : progress < .455 ? 1 : progress < .82 ? 2 : 3; }

export default function ScrollJourney() {
  const journey = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const articles = useRef<(HTMLElement | null)[]>([]);
  const progressRef = useRef(0);
  const counter = useRef<HTMLSpanElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  const returnToChapter = useRef<number | null>(null);
  const [allowed, setAllowed] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [ready, setReady] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [inView, setInView] = useState(true);
  const [requestedStatic, setRequestedStatic] = useState(false);
  const motionAllowed = allowed && !reduced && !requestedStatic;
  const mayRender = motionAllowed && !unavailable;
  const cinematic = motionAllowed && (ready || unavailable);

  const onReady = useCallback(() => setReady(true), []);
  const onUnavailable = useCallback(() => { setReady(false); setUnavailable(true); }, []);

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      setReduced(preference.matches);
      if (preference.matches) setReady(false);
    };
    sync();
    setAllowed(true);
    preference.addEventListener('change', sync);
    return () => preference.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const wrapper = journey.current;
    if (!wrapper || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { rootMargin: '120px 0px' });
    observer.observe(wrapper);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const wrapper = journey.current;
    const viewport = stage.current;
    if (!wrapper || !viewport) return;
    if (!cinematic) {
      progressRef.current = 0;
      if (returnToChapter.current !== null) {
        articles.current[returnToChapter.current]?.scrollIntoView({ behavior: 'instant', block: 'center' });
        returnToChapter.current = null;
      }
      return;
    }
    let frame = 0;
    let currentChapter = -1;
    let target = 0;
    let lastTime = 0;
    function paint(now: number) {
      frame = 0;
      if (!wrapper) return;
      const difference = target - progressRef.current;
      const elapsed = lastTime ? Math.min(120, now - lastTime) : 16;
      const settle = Math.abs(difference) < .00015 || Math.abs(difference) > .28 || currentChapter < 0;
      const progress = settle ? target : progressRef.current + difference * (1 - Math.exp(-elapsed / 86));
      lastTime = now;
      progressRef.current = progress;
      wrapper.style.setProperty('--pj-progress', progress.toFixed(5));
      const shade = ease((progress - .202) / .064) * (1 - ease((progress - .702) / .092));
      wrapper.style.setProperty('--pj-shade', shade.toFixed(3));
      const surface = progress < .853 ? 'ink' : 'paper';
      if (wrapper.dataset.surface !== surface) wrapper.dataset.surface = surface;
      const activeChapter = chapterAt(progress);
      if (activeChapter !== currentChapter) {
        currentChapter = activeChapter;
        wrapper.dataset.chapter = String(activeChapter + 1);
        if (counter.current) counter.current.textContent = `0${activeChapter + 1}`;
        if (label.current) label.current.textContent = activeChapter === 0 ? 'Scorri per entrare ↓' : chapters[activeChapter].name;
        articles.current.forEach((element, index) => {
          if (element) element.dataset.active = String(index === activeChapter);
        });
      }
      for (let index = 0; index < cues.length; index++) {
        const node = articles.current[index];
        if (!node) continue;
        const cue = cues[index];
        const arrive = cue.in === 0 ? 1 : ease((progress - cue.start) / (cue.in - cue.start));
        const leave = cue.out === 1 ? 0 : ease((progress - cue.out) / (cue.end - cue.out));
        const opacity = arrive * (1 - leave);
        node.style.setProperty('--pj-opacity', opacity.toFixed(3));
        if (opacity === 0) continue;
        node.style.setProperty('--pj-x', `${(cue.direction * ((1 - arrive) * 7 + leave * 13)).toFixed(2)}vw`);
        node.style.setProperty('--pj-y', `${((1 - arrive) * 5 - leave * 7).toFixed(2)}vh`);
        node.style.setProperty('--pj-scale', (.94 + arrive * .06 + leave * .22).toFixed(3));
        node.style.setProperty('--pj-cut', `${((1 - arrive) * 85 + leave * 68).toFixed(2)}%`);
      }
      if (progress === target) lastTime = 0;
      else frame = requestAnimationFrame(paint);
    }
    function schedule() {
      if (!wrapper || !viewport) return;
      const rect = wrapper.getBoundingClientRect();
      target = clamp(-rect.top / Math.max(1, rect.height - viewport.offsetHeight));
      if (!frame) frame = requestAnimationFrame(paint);
    }
    schedule();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      cancelAnimationFrame(frame);
    };
  }, [cinematic]);

  function changeMotion() {
    if (cinematic) {
      returnToChapter.current = chapterAt(progressRef.current);
      setRequestedStatic(true);
      setReady(false);
    } else {
      setRequestedStatic(false);
    }
  }

  return (
    <section id="esperienza" ref={journey} className="pj-journey" data-mode={cinematic ? 'cinematic' : 'reading'} data-chapter="1" aria-label="Il lavoro cambia forma">
      <div className="pj-stage" ref={stage}>
        <div className="pj-world-frame" aria-hidden="true">
          {mayRender && <ScrollWorld className="pj-world" progressRef={progressRef} active={inView} onReady={onReady} onUnavailable={onUnavailable} />}
          {motionAllowed && unavailable && <CSSWorld className="pj-world" progressRef={progressRef} active={inView} />}
        </div>
        <div className="pj-paper-study" aria-hidden="true">
          <i /><i /><i /><i /><i /><i />
        </div>
        <div className="pj-chapters">
          {chapters.map((chapter, index) => (
            <article key={chapter.name} ref={node => { articles.current[index] = node; }} className={`pj-chapter pj-chapter-${index + 1}`} data-active={index === 0 ? 'true' : 'false'}>
              <div className="pj-chapter-inner">
                <p className="pj-caption">{index === 0 ? 'Studio di automazione AI' : index === 1 ? 'Dalla richiesta' : index === 2 ? 'Esempio di flusso' : 'Al tuo tempo'}</p>
                {index === 0 ? <h1>{chapter.title}</h1> : <h2>{chapter.title}</h2>}
                <p className="pj-chapter-copy">{chapter.copy}</p>
                {index === 0 && <p className="pj-scroll-cue">Scorri per entrare <ArrowDown aria-hidden="true" /></p>}
              </div>
            </article>
          ))}
        </div>
        <div className="pj-controls">
          <Link className="pj-skip" href="#soluzioni"><ArrowDownRight aria-hidden="true" />Salta l’esperienza</Link>
          <div className="pj-timeline" aria-hidden="true"><span ref={counter}>01</span><i /><span>04</span><span className="pj-timeline-name" ref={label}>Scorri per entrare ↓</span></div>
          {allowed && !reduced && (cinematic || requestedStatic) && (
            <button type="button" className="pj-motion" onClick={changeMotion}>
              {cinematic ? <Minus aria-hidden="true" /> : <Plus aria-hidden="true" />}{cinematic ? 'Riduci movimento' : 'Attiva movimento'}
            </button>
          )}
        </div>
      </div>
      <Link className="pj-static-next" href="#soluzioni">Scopri cosa costruiamo <ArrowDown aria-hidden="true" /></Link>
    </section>
  );
}
