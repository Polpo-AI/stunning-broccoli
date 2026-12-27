'use client';

import Link from 'next/link';
import PolpoIcon from '@/components/landing/PolpoIcon';
import { privacyPath, privacyVersion } from '@/lib/research/privacy';
import { inviteCode as validInvite, inviteFromHash } from '@/lib/research/invite';
import { useEffect, useRef, useState } from 'react';
import { type Answers, type Audience, type Field, type Texts, ageBandOf, compactAnswers, isScreenedOut, progressFor, showsQuestionCount, startScreen as firstScreen, isUnderAge, numberedQuestions, otherTextId, OTHER_TEXT_MAX, questions, relevantTexts, surveyVersion, toggle, updateAnswer, validQuestion } from '@/lib/research/questions';

/** Icone dei mockup per la domanda 2 dei circoli (sport praticati). */
const SPORT_ICONS: Record<string, React.ReactNode> = {
  padel: <><path d="M14.5 3.5a6 6 0 0 1 0 8.5c-1.6 1.6-3.7 2-5.6 1.2L5 17l-1.5-1.5 3.8-3.9c-.8-1.9-.4-4 1.2-5.6a6 6 0 0 1 6-2.5Z" /><path d="M11 7h.01M13.5 6.5h.01M12.5 9h.01M15 8.5h.01M10 10h.01" /><circle cx="18.5" cy="18.5" r="2" /></>,
  tennis: <><circle cx="12" cy="12" r="8.5" /><path d="M5.5 6.5c3 2.5 3 8.5 0 11M18.5 6.5c-3 2.5-3 8.5 0 11" /></>,
  pickleball: <><path d="M15 3.5a5 5 0 0 1 4.5 6.8L13 15.5 8.5 11l5.2-6.5A5 5 0 0 1 15 3.5Z" /><path d="m9.8 13.7-5.3 5.3" /><circle cx="18" cy="18" r="2" /></>,
  football: <><circle cx="12" cy="12" r="8.5" /><path d="m12 8 3 2.2-1.1 3.6h-3.8L9 10.2 12 8ZM12 8V3.5m3 6.7 4.2-1.4m-5.3 5 2.6 3.6m-6.4-3.6-2.6 3.6M9 10.2 4.8 8.8" /></>,
  other: <><path d="M6 12h.01M12 12h.01M18 12h.01" strokeWidth="2.6" /></>,
};
function SportIcon({ sport }: { sport: string }) {
  const icon = SPORT_ICONS[sport];
  return icon ? <svg className="club-sport-icon" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{icon}</svg> : null;
}
type Screen = 'intro' | 'questions' | 'review' | 'contact' | 'done' | 'screened';
function Choices({ field, values, onChange, text, onText, club, groupTitle }: { club: boolean; groupTitle: string; field: Field; values: string[]; onChange: (values: string[]) => void; text: string; onText: (value: string) => void }) {
  const limitReached = !!field.max && values.length >= field.max;
  return <fieldset className={field.scale ? 'research-field research-scale' : 'research-field'}>
    <legend className={field.label ? undefined : "sr-only"}>{field.label || groupTitle}</legend>
    {field.optional && <p className="research-optional">Facoltativa: puoi continuare senza rispondere.</p>}
    {field.scale && <p className="research-scale-ends"><span>{field.options[0].label}</span><span>{field.options[4].label}</span></p>}{field.multi && (!club || !!field.max) && <p className="research-selection" aria-live="polite">{values.length}{field.max ? ` di ${field.max}` : ''} selezioni{field.max ? ' · Puoi deselezionare per cambiare.' : ''}</p>}
    <div className="research-options">{field.options.map(option => {
      const checked = values.includes(option.value);
      const disabled = limitReached && !checked && !field.exclusive?.includes(option.value);
      return <label key={option.value} className={`research-option${checked ? ' is-selected' : ''}${disabled ? ' is-unavailable' : ''}`}>
        <input type={field.multi ? 'checkbox' : 'radio'} name={field.id} value={option.value} aria-label={option.label} checked={checked} disabled={disabled} onChange={() => onChange(toggle(field, values, option.value))} />
        <span>{field.scale && /^[1-5]$/.test(option.value) ? option.value : option.label}</span>{club ? field.id === 'sports' && <SportIcon sport={option.value} /> : <span className="research-mark" aria-hidden="true">{checked ? '✓' : '+'}</span>}
      </label>;
    })}</div>
    {field.other && values.includes(field.other) && <label className="research-detail">{club ? 'Specificare' : 'Specifica (facoltativo)'}<input type="text" required={club} maxLength={OTHER_TEXT_MAX} value={text} onChange={event => onText(event.target.value)} placeholder="Scrivi in breve, senza nomi o recapiti" /></label>}
  </fieldset>;
}

export default function Survey({ audience, collectionEnabled = false }: { audience: Audience; collectionEnabled?: boolean }) {
  const startScreen: Screen = firstScreen(audience);
  const [screen, setScreen] = useState<Screen>(startScreen);
  // Do not steal focus or scroll on page load when the page opens on a question.
  const skipFocus = useRef(startScreen === 'questions');
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Answers>({});
  const [texts, setTexts] = useState<Texts>({});
  const [screenedForAge, setScreenedForAge] = useState(false);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [receipts, setReceipts] = useState<{purpose: string; code: string}[]>([]);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [responseSaved, setResponseSaved] = useState(false);
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactName, setContactName] = useState('');
  const [clubName, setClubName] = useState('');
  const [clubContact, setClubContact] = useState('');
  const [preferredTime, setPreferredTime] = useState('');
  const [researchContact, setResearchContact] = useState(false);
  const [contactSaved, setContactSaved] = useState(false);
  const [contactSending, setContactSending] = useState(false);
  const [submissionKey, setSubmissionKey] = useState('');
  const [contactKey, setContactKey] = useState('');
  // team#195: codice invito del circolo dal frammento del link (#c=…). Si toglie subito dall'indirizzo e resta solo nella
  // scheda (sessionStorage), così un ricaricamento non lo perde e non finisce in cronologia o segnalibri.
  const [invite, setInvite] = useState<string | null>(null);
  useEffect(() => {
    if (audience === 'giocatori') return;
    const storageKey = audience === 'beauty' ? 'polpo-research-invite-beauty' : 'polpo-research-invite';
    try {
      const fromLink = inviteFromHash(window.location.hash);
      if (fromLink) {
        sessionStorage.setItem(storageKey, fromLink);
        window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
      }
      setInvite(fromLink ?? validInvite(sessionStorage.getItem(storageKey)));
    } catch { /* storage non disponibile: si procede senza codice */ }
  }, [audience]);
  const title = useRef<HTMLHeadingElement>(null);
  const recall = useRef<HTMLDivElement>(null);
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Auto-advance only follows a pointer choice: arrow keys move through radios and must not skip the question.
  const pointerChoice = useRef(false);
  const clearAdvance = () => {
    if (advanceTimer.current !== null) clearTimeout(advanceTimer.current);
    advanceTimer.current = null;
  };
  useEffect(() => () => {
    if (advanceTimer.current !== null) clearTimeout(advanceTimer.current);
  }, []);
  const isPlayer = audience === 'giocatori';
  // Beauty usa layout e flusso dei circoli, con testi suoi e la sua informativa.
  const isBeauty = audience === 'beauty';
  const policy = privacyPath(audience);
  const playerAgeBand = isPlayer ? ageBandOf(answers) : null;
  const allQuestions = questions(audience, answers);
  const question = allQuestions[step];
  const total = allQuestions.length;
  const last = total - 1;
  const progress = progressFor(audience, step, total);
  const version = surveyVersion(audience);
  const adultPlayer = playerAgeBand === '18_plus';
  // Optional, multi-choice and free-text questions need an explicit Continue.
  // Clubs: a single choice moves on by itself, unless "Altro" opens the text to fill in.
  const manual = (item = question, current = answers) => !!item && (!!item.texts?.length || item.fields.some(f => f.multi || f.optional || (f.other && (isPlayer || !!current[f.id]?.includes(f.other)))));
  function setText(id: string, value: string) { setTexts(previous => ({ ...previous, [id]: value })); setSubmissionKey(''); }
  useEffect(() => {
    if (screen === 'intro') return;
    if (skipFocus.current) { skipFocus.current = false; return; }
    // Move accessibility focus without triggering the browser's unpredictable focus scroll.
    const frame = requestAnimationFrame(() => {
      const heading = title.current;
      heading?.focus({ preventScroll: true });
      if (heading && window.matchMedia('(max-width: 700px)').matches) {
        // Align the actual question, not the container above its progress bar.
        // A fixed offset leaves room for the site header while showing answers immediately.
        // When question 9 recalls the previous answers, show that block first.
        const target = recall.current ?? heading;
        const headingTop = window.scrollY + target.getBoundingClientRect().top;
        const header = document.querySelector<HTMLElement>('header');
        const headerHeight = header?.getBoundingClientRect().height ?? 0;
        const offset = Math.min(headerHeight, 76) + 12;
        window.scrollTo({ top: Math.max(0, headingTop - offset), behavior: 'instant' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [screen, step]);
  function navigate(next: Screen) { clearAdvance(); setError(''); setScreen(next); }
  function reset() { setScreenedForAge(false); setReceipts([]); setAnswers({}); setTexts({}); setContactPhone(''); setContactName(''); setClubName(''); setClubContact(''); setPreferredTime(''); setConsentAccepted(false); setStep(0); setResponseSaved(false); setContactEmail(''); setResearchContact(false); setContactSaved(false); setSubmissionKey(''); setContactKey(''); navigate(startScreen); }
  function finish() { setAnswers({}); setTexts({}); setContactPhone(''); setContactName(''); setClubName(''); setClubContact(''); setPreferredTime(''); setConsentAccepted(false); setContactEmail(''); setResearchContact(false); setContactKey(''); navigate('done'); }
  function next() {
    clearAdvance();
    if (!isPlayer && question.fields.some(field => field.other && answers[field.id]?.includes(field.other) && !texts[otherTextId(field.id)]?.trim())) { setError('Specifica la risposta nel campo di testo.'); return; }
    if (!validQuestion(question, answers)) { setError(audience === 'circoli' && question.number === '03' ? 'Seleziona una fascia per ogni sport indicato.' : question.number === '03a' ? 'Seleziona una fascia per ogni riga.' : 'Scegli una risposta per ogni gruppo.'); return; }
    setError('');
    if (isPlayer && isScreenedOut(answers)) { setScreenedForAge(isUnderAge(answers)); setAnswers({}); setTexts({}); navigate('screened'); return; }
    if (step >= last) navigate('review'); else setStep(step + 1);
  }
  function choose(field: Field, values: string[]) {
    clearAdvance();
    setError('');
    setSubmissionKey('');
    const updated = updateAnswer(answers, field.id, values);
    setAnswers(updated);
    if (!isPlayer) setTexts(previous => relevantTexts(audience, updated, previous));
    const updatedQuestion = questions(audience, updated)[step];
    // Multiple-choice and free-text questions require an explicit Continue action.
    // With multiple single-choice fields, only advance after the last is answered.
    const byPointer = pointerChoice.current;
    pointerChoice.current = false;
    if (!byPointer) return;
    const screened = isPlayer && isScreenedOut(updated);
    if (!screened && (manual(updatedQuestion, updated) || !validQuestion(updatedQuestion, updated))) return;
    const lastStep = questions(audience, updated).length - 1;
    advanceTimer.current = setTimeout(() => {
      advanceTimer.current = null;
      if (screened) { setScreenedForAge(isUnderAge(updated)); setAnswers({}); setTexts({}); navigate('screened'); }
      else if (step >= lastStep) navigate('review');
      else setStep(current => current === step ? current + 1 : current);
    }, 250);
  }
  async function saveResponse() {
    if (!collectionEnabled || !consentAccepted || sending || responseSaved) return;
    setSending(true); setError('');
    const key = submissionKey || crypto.randomUUID();
    setSubmissionKey(key);
    try {
      const sentTexts = relevantTexts(audience, answers, texts);
      const payload = { audience, surveyVersion: version, answers: compactAnswers(answers), ...(Object.keys(sentTexts).length ? { texts: sentTexts } : {}), ...(isPlayer ? { ageConfirmed: playerAgeBand !== null, ageBand: playerAgeBand } : {}), consentAccepted, privacyVersion: privacyVersion(audience), idempotencyKey: key, website: '', ...(!isPlayer && invite ? { inviteCode: invite } : {}) };
      const result = await fetch('/api/research/responses', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), cache: 'no-store' });
      const receipt = await result.json().catch(() => null);
      if (!result.ok || receipt?.status !== 'saved') throw new Error(receipt?.message || 'Non possiamo confermare il salvataggio. Riprova.');
      setResponseSaved(true);
      setReceipts(previous => [...previous, {purpose: 'response', code: key}]);
      navigate('contact');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Non possiamo confermare il salvataggio. Le risposte sono ancora disponibili: riprova.');
    } finally { setSending(false); }
  }
  // Circolo invitato: email e telefono li abbiamo già dall'invito, qui solo spunta e nome facoltativo (team#195).
  const invited = !isPlayer && !!invite;
  async function saveContact(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!collectionEnabled || !researchContact || contactSending || contactSaved || (isPlayer && !adultPlayer)) return;
    setContactSending(true); setError('');
    const contact = clubContact.trim();
    const email = isPlayer ? contactEmail.trim() : contact.includes('@') ? contact : '';
    const phone = isPlayer ? contactPhone.trim() : email ? '' : contact;
    const key = contactKey || crypto.randomUUID();
    setContactKey(key);
    try {
      const result = await fetch('/api/research/contacts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...(invited ? { inviteCode: invite } : { ...(email ? { email } : {}), ...(phone ? { phone } : {}) }), ...(contactName.trim() ? { name: contactName.trim() } : {}), ...(!isPlayer && !invited ? { clubName: clubName.trim(), preferredTime: preferredTime.trim() } : {}), researchContact, marketingOptIn: false, ageConfirmed: true, ageBand: '18_plus', consentAccepted: researchContact, privacyVersion: privacyVersion(audience), idempotencyKey: key, website: '' }), cache: 'no-store',
      });
      const receipt = await result.json().catch(() => null);
      if (!result.ok || receipt?.status !== 'saved') throw new Error(receipt?.message || 'Non possiamo confermare il salvataggio del recapito. Riprova.');
      setContactSaved(true);
      setReceipts(previous => [...previous, {purpose: 'contact', code: key}]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Non possiamo confermare il salvataggio del recapito. Riprova.');
    } finally { setContactSending(false); }
  }
  const panel = <>
          {screen === 'questions' && <>
            {isPlayer && step === 0 && <div className="research-welcome">
              <p className="research-eyebrow">IL PUNTO DI VISTA DI CHI GIOCA</p>
              <p className="research-lead">Stiamo studiando come vengono organizzate le partite e le prenotazioni di padel e tennis. Ci interessano le tue esperienze reali, anche quando tutto funziona bene.</p>
              <p className="research-incentive">Potresti ricevere sconti nei circoli che frequenti: chiedi al tuo circolo se ci sono promozioni per chi risponde.</p>
              <p className="research-fine">Circa 3–4 minuti. Per partecipare devi avere almeno 14 anni: la fascia d’età è chiesta alla fine. {collectionEnabled ? <>Le risposte vengono inviate solo dopo il riepilogo e un tuo invio esplicito. <a href={policy} target="_blank" rel="noopener noreferrer">Leggi l’informativa</a>.</> : 'Questa è una prova privata: usa risposte fittizie, non vengono inviate né salvate.'}</p>
            </div>}
            {progress?.label && <div className="research-progress-label"><span>Domanda {question.number.replace(/^0/, '')} di {numberedQuestions(audience)}</span><span>{progress.value}% completato</span></div>}
            {progress && <progress value={progress.value} max={progress.max} aria-label="Avanzamento del questionario" />}
            {question.recall && question.recall.length > 0 && <div ref={recall} id="question-recall" className="research-recall"><p>In riferimento a:</p><ul>{question.recall.map(item => <li key={item}>{item}</li>)}</ul><p>della domanda precedente.</p></div>}
            <h1 ref={title} tabIndex={-1} aria-describedby={question.recall?.length ? 'question-recall' : undefined}>{question.title}</h1><p className="research-hint" id="question-hint">{question.hint || (isPlayer ? '' : question.fields.some(f => f.multi) ? 'Puoi selezionare più risposte' : 'Seleziona una risposta')}</p>
            <form onSubmit={event => { event.preventDefault(); next(); }} onPointerDownCapture={() => { pointerChoice.current = true; }} onKeyDownCapture={() => { pointerChoice.current = false; }} aria-describedby="question-hint">
              {question.fields.map(field => <Choices club={!isPlayer} groupTitle={question.title} key={field.id} field={field} values={answers[field.id] ?? []} onChange={values => choose(field, values)} text={texts[otherTextId(field.id)] ?? ''} onText={value => setText(otherTextId(field.id), value)} />)}
              {question.texts?.map(text => <label key={text.id} className="research-detail">{text.label} <span>(facoltativo, massimo {text.max} caratteri)</span><input type="text" maxLength={text.max} value={texts[text.id] ?? ''} onChange={event => setText(text.id, event.target.value)} placeholder={text.placeholder} /></label>)}
              {error && <p role="alert" className="research-error">{error}</p>}
              {/* Circoli, domanda 1 a risposta singola: niente pulsanti finché non si sceglie (si va avanti da soli). */}{(isPlayer || step > 0 || manual() || validQuestion(question, answers)) && <div className="research-actions">{step === 0 ? <span /> : <button type="button" className="research-secondary" onClick={() => { clearAdvance(); setError(''); setStep(step - 1); }}>{!isPlayer && <PolpoIcon name="previous" />}Indietro</button>}{/* A question already answered (back, or Modifica from the review) keeps Continua, so the same answer can be confirmed. */}{(manual() || validQuestion(question, answers)) && <button className="research-primary" type="submit">{step >= last ? 'Rivedi le risposte' : 'Continua'} <PolpoIcon name={isPlayer ? 'outward' : 'next'} /></button>}</div>}
            </form>
          </>}
          {screen === 'review' && <>
            <p className="research-eyebrow">{showsQuestionCount(audience) ? 'RIEPILOGO DELLE RISPOSTE' : 'RIEPILOGO'}</p><h1 ref={title} tabIndex={-1}>Tutto come volevi?</h1><p className="research-hint">Puoi correggere le scelte. Nessuna risposta è stata inviata.</p>
            <ol className="research-review">{allQuestions.map((item, index) => <li key={item.number}><div><h2>{isPlayer ? index + 1 : item.number.replace(/^0/, '')}. {item.title}</h2>{item.fields.map(field => <p key={field.id}>{field.label && <strong>{field.label}: </strong>}{(answers[field.id] ?? []).map(value => field.options.find(option => option.value === value)?.label).filter(Boolean).join('; ') || (field.optional ? 'Nessuna risposta' : 'Da completare')}{field.other && answers[field.id]?.includes(field.other) && texts[otherTextId(field.id)]?.trim() ? ` (${texts[otherTextId(field.id)].trim()})` : ''}</p>)}{item.texts?.map(text => <p key={text.id}><strong>{text.label} </strong>{texts[text.id]?.trim() || 'Nessuna risposta'}</p>)}</div><button aria-label={`Modifica domanda ${isPlayer ? index + 1 : item.number}`} disabled={sending} onClick={() => { setStep(index); navigate('questions'); }}>Modifica</button></li>)}</ol>

            {collectionEnabled && <label className="research-age-check"><input type="checkbox" checked={consentAccepted} disabled={sending} onChange={event => setConsentAccepted(event.target.checked)} /><span>Ho letto l’<a href={policy} target="_blank" rel="noopener noreferrer">informativa</a> e acconsento al trattamento delle risposte per questa ricerca. Posso revocare il consenso con il codice ricevuto. Nessun marketing.</span></label>}
            {error && <p role="alert" className="research-error">{error}</p>}
            <div className="research-actions"><button className="research-secondary" disabled={sending} onClick={() => { setStep(last); navigate('questions'); }}>Indietro</button><button className="research-primary" disabled={sending || (collectionEnabled && !consentAccepted)} onClick={() => { const missing = allQuestions.findIndex(item => !validQuestion(item, answers)); if (missing >= 0) { setStep(missing); navigate('questions'); setError('Completa questa domanda dopo la modifica del percorso.'); } else if (collectionEnabled) void saveResponse(); else navigate('contact'); }}>{sending ? 'Salvataggio…' : collectionEnabled ? 'Invia le risposte' : 'Prosegui senza invio'} →</button></div>
          </>}
          {screen === 'contact' && <>
            <p className="research-eyebrow">FUORI DAL QUESTIONARIO · FACOLTATIVO</p><h1 ref={title} tabIndex={-1}>{isPlayer ? <>Grazie per le risposte.<br /><em>Ci racconti di più?</em></> : <>Restare in contatto?<br /><em>Un’intervista di ricerca.</em></>}</h1>
            <p className="research-hint">{collectionEnabled && responseSaved ? 'Le risposte sono state salvate. ' : ''}{isPlayer ? 'Se vuoi, puoi lasciare un recapito per un colloquio di ricerca di circa 15 minuti. Non è obbligatorio per inviare il questionario.' : isBeauty ? 'Grazie per il contributo. Se desideri raccontarci meglio come gestite gli appuntamenti nella tua attività, puoi chiedere un’intervista di ricerca di circa 10–15 minuti. È facoltativa e non comporta impegni commerciali.' : 'Grazie per il contributo. Se desideri raccontarci meglio le procedure del tuo circolo, puoi chiedere un’intervista di ricerca di circa 20–25 minuti. È facoltativa e non comporta impegni commerciali.'}</p>
            {adultPlayer && <p className="research-incentive">Potresti ricevere sconti nei circoli che frequenti: chiedi al tuo circolo se ci sono promozioni per chi risponde o partecipa al colloquio.</p>}
            {isPlayer && !adultPlayer ? <><p className="research-fine">Il ricontatto è riservato ai maggiorenni: per chi ha 14–17 anni non raccogliamo recapiti.</p><div className="research-actions"><span /><button className="research-primary" onClick={finish}>Termina</button></div></> : collectionEnabled ? <form onSubmit={saveContact}><fieldset className="research-contact"><legend>Contatto facoltativo, separato dalle risposte</legend>
              <label><input type="checkbox" disabled={contactSaved || contactSending} checked={researchContact} onChange={event => { setResearchContact(event.target.checked); setContactKey(''); }} /> {invited ? <>Potete ricontattarci per un breve colloquio di ricerca all’email o al telefono a cui ci avete scritto. Confermo di essere maggiorenne; posso revocare il consenso in qualsiasi momento.</> : <>Desidero essere ricontattato/a per un breve colloquio di ricerca. {!isPlayer && 'Confermo di essere maggiorenne. '}Acconsento al trattamento dei recapiti che indico per organizzare il colloquio{isPlayer ? ' e per ricevere l’eventuale sconto' : ''}; posso revocare il consenso in qualsiasi momento.</>}</label>
              {researchContact && invited && <label>Nome (facoltativo)<input type="text" disabled={contactSaved || contactSending} maxLength={80} autoComplete="name" value={contactName} onChange={event => { setContactName(event.target.value); setContactKey(''); }} /></label>}
              {researchContact && !invited && <>
                <label>Nome (facoltativo)<input type="text" disabled={contactSaved || contactSending} maxLength={80} autoComplete={isPlayer ? "given-name" : "name"} value={contactName} onChange={event => { setContactName(event.target.value); setContactKey(''); }} /></label>
                {!isPlayer && <label>{isBeauty ? 'Nome dell’attività' : 'Nome circolo'}<input type="text" required maxLength={120} autoComplete="organization" disabled={contactSaved || contactSending} value={clubName} onChange={event => { setClubName(event.target.value); setContactKey(''); }} /></label>}
                {isPlayer ? <><label>Email<input type="email" disabled={contactSaved || contactSending} maxLength={254} autoComplete="email" value={contactEmail} onChange={event => { setContactEmail(event.target.value); setContactKey(''); }} /></label>
                <label>oppure telefono<input type="tel" disabled={contactSaved || contactSending} maxLength={24} autoComplete="tel" value={contactPhone} onChange={event => { setContactPhone(event.target.value); setContactKey(''); }} /></label>
                </> : <label>Email o telefono<input type="text" required maxLength={254} disabled={contactSaved || contactSending} value={clubContact} onChange={event => { setClubContact(event.target.value); setContactKey(''); }} /></label>}
                {!isPlayer && <label>Fascia oraria preferita (facoltativa)<input type="text" maxLength={80} disabled={contactSaved || contactSending} value={preferredTime} onChange={event => { setPreferredTime(event.target.value); setContactKey(''); }} /></label>}
              </>}
              <p className="research-fine">{invited ? 'Non serve scrivere email o telefono: usiamo quelli dell’invito. ' : 'Basta un’email o un telefono. '}Il recapito serve solo per il colloquio di ricerca{isPlayer ? ' e per l’eventuale sconto a chi lo svolge' : ''}, non attiva comunicazioni promozionali e resta separato dalle risposte. <a href={policy} target="_blank" rel="noopener noreferrer">Leggi l’informativa dedicata</a>.</p>
              {error && <p role="alert" className="research-error">{error}</p>}
              {contactSaved && <p role="status">Il recapito è stato salvato separatamente.</p>}
              <div className="research-actions"><button type="button" className="research-secondary" disabled={contactSending} onClick={finish}>{contactSaved ? 'Termina' : 'Termina senza lasciare recapiti'}</button><button className="research-primary" disabled={contactSending || contactSaved || !researchContact || (invited ? false : isPlayer ? !contactEmail.trim() && !contactPhone.trim() : !clubContact.trim())}>{contactSending ? 'Salvataggio…' : contactSaved ? 'Salvato' : invited ? 'Conferma' : 'Salva il recapito'}</button></div>
            </fieldset></form> : <>
              <fieldset disabled className="research-contact"><legend>Contatto non disponibile nella preview</legend><label><input type="checkbox" /> Desidero essere ricontattato/a per un breve colloquio di ricerca.</label><label>Nome (facoltativo)<input type="text" placeholder="Campo disattivato" autoComplete="off" /></label><label>Email<input type="email" placeholder="Campo disattivato" autoComplete="off" /></label><label>oppure telefono<input type="tel" placeholder="Campo disattivato" autoComplete="off" /></label></fieldset>
              <p className="research-fine">Qui non raccogliamo recapiti né richieste di ricontatto. L’informativa e il sistema di raccolta devono essere completati prima dell’attivazione.</p>
              <div className="research-actions"><button className="research-secondary" onClick={() => navigate('review')}>Rivedi risposte</button><button className="research-primary" onClick={finish}>Termina la prova</button></div>
            </>}
          </>}
          {screen === 'screened' && <><p className="research-eyebrow">GRAZIE</p><h1 ref={title} tabIndex={-1}>Grazie lo stesso.<br /><em>Qui ci fermiamo.</em></h1><p className="research-lead">{screenedForAge ? 'Per partecipare a questa ricerca devi avere almeno 14 anni. Non abbiamo inviato né salvato nessuna risposta.' : 'Questa ricerca riguarda chi ha giocato o seguito lezioni di padel o tennis negli ultimi 3 mesi. Non abbiamo inviato né salvato nessuna risposta.'}</p><button className="research-primary" onClick={reset}>Chiudi</button></>}
          {screen === 'done' && <><p className="research-eyebrow">{responseSaved ? 'RICERCA COMPLETATA' : 'PROVA COMPLETATA'}</p><h1 ref={title} tabIndex={-1}>{responseSaved ? <>Grazie.<br /><em>La tua voce conta.</em></> : <>Grazie per la prova.<br /><em>Qui ci fermiamo.</em></>}</h1><p className="research-lead">{responseSaved ? 'Le risposte sono state salvate. Il recapito è stato gestito separatamente solo se lo hai richiesto.' : 'Nessun dato è stato inviato. Le risposte della prova sono state cancellate dalla memoria della pagina.'}</p><button className="research-primary" onClick={reset}>{responseSaved ? 'Chiudi' : 'Prova di nuovo ↗'}</button></>}
  </>;
  const notes = <>
      {receipts.length > 0 && <aside className="research-privacy" aria-label="Codici di revoca"><h2>Conserva i tuoi codici di revoca</h2><p>Copiali prima di chiudere o ricominciare: non li salviamo nel browser. Chi li possiede può cancellare i dati corrispondenti.</p>{receipts.map(receipt => <p key={receipt.purpose}>{receipt.purpose === 'response' ? 'Risposte' : 'Recapito'}: <code>{receipt.code}</code></p>)}<a href="/ricerca/revoca">Revoca il consenso e cancella i dati</a></aside>}
      <details className="research-privacy"><summary>Informazioni sulla ricerca e sui dati</summary>{collectionEnabled ? <><p>Le risposte vengono inviate ai server di Polpo AI dopo il tuo invio esplicito. Non includono IP, user agent, email o identificativi pubblicitari nel dataset di ricerca. I recapiti, se forniti, sono acquisiti separatamente e non collegati alle risposte. <a href={policy} target="_blank" rel="noopener noreferrer">Leggi l’informativa dedicata</a>.</p><p>Hosting, protezione anti-abuso e registri tecnici possono trattare dati tecnici di navigazione. Le risposte sono conservate per il periodo indicato nell’informativa.</p></> : <><p>Le risposte restano nella memoria della pagina e non vengono trasmesse, registrate nei log applicativi o conservate in cookie e storage del browser. Non inserire dati reali o informazioni su altre persone. I campi contatto e consenso sono disabilitati. I servizi di analytics dell’app non vengono montati su queste pagine.</p><p>Il servizio di hosting e la protezione di accesso possono trattare dati tecnici di navigazione: questa prova non promette anonimato assoluto. Prima della raccolta serviranno un’informativa approvata con titolare, finalità, basi giuridiche, conservazione, destinatari e diritti, più un backend verificato. Non usiamo la bozza privacy della mini-consulenza come informativa per la ricerca.</p></>}<p>La ricerca esplora comportamenti e intenzioni dichiarate. Non misura disponibilità a pagare, compatibilità tecnica con gestionali o risultati economici. Nessuna funzione AI è attivata.</p></details>
  </>;
  const noscript = <noscript><p className="research-fine">La prova interattiva richiede JavaScript. Nessuna risposta può essere inviata da questa pagina.</p></noscript>;
  if (!isPlayer) {
    // Circoli: layout dei mockup (header proprio, titolo a sinistra, card della domanda a destra).
    const firstQuestion = screen === 'questions' && step === 0;
    return <section className={`research research--aurora research--club${isBeauty ? ' research--beauty' : ''}`} aria-label={isBeauty ? 'Ricerca beauty' : `Ricerca padel: ${audience}`}>
      <div className="research-orbit" aria-hidden="true" />
      <div className="research-shell">
        <header className="club-top">
          <Link className="club-logo" href="/" aria-label="Polpo AI, homepage"><PolpoIcon name="polpo" /> Polpo AI</Link>
          <p className="club-meta"><span className="club-time"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>Circa 3 minuti</span><span className="club-voluntary">Partecipazione volontaria</span></p>
        </header>
        <div className={`club-layout${firstQuestion ? ' is-first' : ''}`}>
          <div className="club-intro">
            <p className="club-eyebrow">{isBeauty ? 'Centri estetici, saloni e settore beauty' : 'Circoli di padel e tennis'}</p>
            <p className="club-title">Solo un questionario. <span>Nessuna proposta commerciale.</span></p>
            <p className="club-lead">{isBeauty ? 'Polpo AI studia come centri estetici, saloni e le altre attività del settore beauty gestiscono gli appuntamenti e le comunicazioni con i clienti.' : 'Polpo AI studia come i circoli gestiscono le prenotazioni e le comunicazioni con i giocatori.'}<span className="club-lead-mobile"> Partecipare è facoltativo.</span></p>
          </div>
          <div className="research-panel">{panel}</div>
          {firstQuestion && <aside className="club-privacy" aria-label="Privacy e invio">
            <p className="club-privacy-title"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6l-7-3Z" /><path d="m9 12 2 2 4-4" /></svg>Privacy e invio</p>
            {collectionEnabled ? <><p>Non serve lasciare un recapito.</p><p>Rivedi le risposte nel riepilogo. Le invii solo quando premi «Invia le risposte».</p></> : <p>Questa è una prova privata: usa risposte fittizie, non vengono inviate né salvate.</p>}
            <a href={policy} target="_blank" rel="noopener noreferrer">Leggi l’informativa <PolpoIcon name="outward" /></a>
          </aside>}
        </div>
        {notes}
      </div>
      {noscript}
    </section>;
  }
  return <section className="research research--aurora" aria-label={`Ricerca padel: ${audience}`}>
    <div className="research-orbit" aria-hidden="true" />
    <div className="research-shell">
      <div className="research-topline"><span>POLPO AI <span aria-hidden="true">/</span> RICERCA PADEL E TENNIS</span><span className="research-badge">{collectionEnabled ? 'Ricerca · risposte salvate separatamente' : 'Anteprima · nessun invio'}</span></div>
      <div className="research-band" aria-hidden="true" />
      <div className="research-workspace">
        <aside className="research-aside"><p className="research-eyebrow">{isPlayer ? 'GIOCATORI' : 'CIRCOLI'}</p><p className="research-aside-title">{isPlayer ? <>Prima ascoltare.<br /><em>Poi immaginare.</em></> : <>Come gestite le prenotazioni <em>nel vostro circolo?</em></>}</p><p>Non ci sono risposte giuste. Anche “nessun problema” ci aiuta a capire.</p><button className="research-text-button" disabled={sending || contactSending} onClick={reset}>Ricomincia la compilazione</button></aside>
        <div className="research-panel">{panel}</div>
      </div>
      {notes}
    </div>
    {noscript}
  </section>;
}
