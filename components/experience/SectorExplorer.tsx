'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, ArrowUpRight } from 'lucide-react';
import { useRef, useState, type KeyboardEvent } from 'react';
import { demoSteps, scenarios } from '@/components/landing/homepage-scenarios';

const catalogNumber = (index: number) => String(index + 1).padStart(2, '0');

export default function SectorExplorer() {
  const [sector, setSector] = useState(0);
  const [step, setStep] = useState(0);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  function select(index: number) {
    setSector(index);
    setStep(0);
  }

  function onTabKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = scenarios.length - 1;
    const destinations: Record<string, number> = {
      ArrowLeft: index === 0 ? last : index - 1,
      ArrowRight: index === last ? 0 : index + 1,
      Home: 0,
      End: last,
    };
    const destination = destinations[event.key];
    if (destination === undefined) return;
    event.preventDefault();
    select(destination);
    tabRefs.current[destination]?.focus();
  }

  return (
    <>
      <div className="px-explorer">
        <div className="px-tabs" role="tablist" aria-label="Scegli un settore">
          {scenarios.map((scenario, index) => (
            <button
              key={scenario.id}
              ref={node => { tabRefs.current[index] = node; }}
              id={`px-tab-${scenario.id}`}
              type="button"
              role="tab"
              aria-controls={`px-panel-${scenario.id}`}
              aria-selected={index === sector}
              tabIndex={index === sector ? 0 : -1}
              onClick={() => select(index)}
              onKeyDown={event => onTabKey(event, index)}
            >
              <span aria-hidden="true">{catalogNumber(index)}</span>{scenario.name}
            </button>
          ))}
        </div>
        {scenarios.map((scenario, index) => (
          <article
            className="px-sector-panel"
            key={scenario.id}
            role="tabpanel"
            id={`px-panel-${scenario.id}`}
            aria-labelledby={`px-tab-${scenario.id}`}
            hidden={sector !== index}
            tabIndex={0}
          >
            {sector === index && <>
              <div className="px-sector-art" data-sector={scenario.id} aria-hidden="true">
                <div className="px-sector-orbit" />
                <Image src={`/worlds-${scenario.prop}.webp`} width={512} height={512} sizes="(max-width: 700px) 65vw, 350px" alt="" />
                <span className="px-art-legend"><i />{scenario.nodes[step]}</span>
              </div>
              <div className="px-sector-story">
                <p className="px-label px-sim-label">Simulazione illustrativa</p>
                <div className="px-step-text" aria-live="polite" aria-atomic="true">
                  <p className="px-step-label">{catalogNumber(step)} / {demoSteps[step]}</p>
                  <h3>{[scenario.request, scenario.work.replace('; consulta', ' e consulta'), scenario.action][step]}</h3>
                  {step === 2 && <p className="px-result">{scenario.result}</p>}
                </div>
                <Link className="px-inline" href={scenario.href}>{scenario.link}<ArrowUpRight aria-hidden="true" /></Link>
              </div>
              <div className="px-step-controls">
                <div className="px-step-dots" role="group" aria-label="Scegli un passaggio">
                  {demoSteps.map((label, stepIndex) => (
                    <button key={label} type="button" aria-label={`Passaggio ${stepIndex + 1}, ${label}`} aria-current={step === stepIndex ? 'step' : undefined} onClick={() => setStep(stepIndex)}><span /></button>
                  ))}
                </div>
                <div className="px-step-arrows">
                  <button type="button" aria-label="Passaggio precedente" disabled={step === 0} onClick={() => setStep(current => current - 1)}><ArrowLeft aria-hidden="true" /></button>
                  <button type="button" aria-label="Passaggio successivo" disabled={step === demoSteps.length - 1} onClick={() => setStep(current => current + 1)}><ArrowRight aria-hidden="true" /></button>
                </div>
              </div>
            </>}
          </article>
        ))}
      </div>
      <noscript>
        <style>{'.polpo-experience .px-explorer{display:none}'}</style>
        <div className="px-sector-static">
          <p className="px-label px-sim-label">Simulazioni illustrative</p>
          <ul>{scenarios.map(scenario => (
            <li key={scenario.id}>
              <h3>{scenario.name}</h3>
              <p>{scenario.request}</p>
              <p>{scenario.work.replace('; consulta', ' e consulta')}</p>
              <p>{scenario.action} {scenario.result}</p>
              <Link className="px-inline" href={scenario.href}>{scenario.link} <ArrowUpRight aria-hidden="true" /></Link>
            </li>
          ))}</ul>
        </div>
      </noscript>
    </>
  );
}
