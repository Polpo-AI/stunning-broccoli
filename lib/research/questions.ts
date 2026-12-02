export type Audience = 'giocatori' | 'circoli';
export type Answers = Record<string, string[]>;
/** Optional free-text answers, stored apart from the closed answers and never in the aggregate view. */
export type Texts = Record<string, string>;
export type Option = { value: string; label: string };
export type Field = { id: string; label: string; options: Option[]; multi?: boolean; max?: number; exclusive?: string[]; scale?: boolean; optional?: boolean; other?: string };
export type OpenText = { id: string; label: string; placeholder: string; max: number };
export type Question = { number: string; title: string; hint: string; fields: Field[]; detail?: boolean; texts?: OpenText[] };
const options = (items: string[]): Option[] => items.map(item => { const [value, label] = item.split('|'); return { value, label }; });
const field = (id: string, label: string, items: string[], extra: Partial<Field> = {}): Field => ({ id, label, options: options(items), ...extra });
const skip = 'skip|Preferisco non rispondere';
/** Each audience has its own questionnaire version: the player survey changed in v5, the club survey did not. */
/** Players open straight on the first question; clubs keep the intro with the age check. */
export const startScreen = (audience: Audience): 'intro' | 'questions' => audience === 'giocatori' ? 'questions' : 'intro';
/** Players are not told how many questions there are. */
export const showsQuestionCount = (audience: Audience) => audience !== 'giocatori';
/** Players see a bare progress bar (no number) on the first 11 questions only; clubs see count and percentage. */
export const PLAYER_PROGRESS_STEPS = 11;
export function progressFor(audience: Audience, step: number, total: number): { value: number; max: number; label: boolean } | null {
  if (audience !== 'giocatori') return { value: step, max: total, label: true };
  if (step >= PLAYER_PROGRESS_STEPS) return null;
  return { value: step, max: PLAYER_PROGRESS_STEPS, label: false };
}
export const SURVEY_VERSIONS: Record<Audience, string> = { giocatori: 'padel-players-v5', circoli: 'padel-surveys-v4' };
export const surveyVersion = (audience: Audience) => SURVEY_VERSIONS[audience];
/** Free text attached to an "Altro" option is stored under `<fieldId>Other`. */
export const otherTextId = (fieldId: string) => `${fieldId}Other`;
export const OTHER_TEXT_MAX = 120;
/** Q01 "No": only Q01 is shown, the player is thanked and nothing is sent. */
export const playsNoSport = (answers: Answers) => !!answers.sport?.includes('no');
/** Q12 "Meno di 14 anni": below the minimum age, nothing is sent. */
export const isUnderAge = (answers: Answers) => answers.age?.[0] === 'under_14';
export const isScreenedOut = (answers: Answers) => playsNoSport(answers) || isUnderAge(answers);
/** Consent age band for players, taken from Q12 (asked at the end, not before starting). */
export function ageBandOf(answers: Answers): '14_17' | '18_plus' | null {
  const age = answers.age?.[0];
  if (!age || age === 'under_14') return null;
  return age === '14_17' ? '14_17' : '18_plus';
}
export function toggle(field: Field, current: string[], value: string): string[] {
  if (!field.multi) return [value];
  if (current.includes(value)) return current.filter(item => item !== value);
  if (field.exclusive?.includes(value)) return [value];
  const next = current.filter(item => !field.exclusive?.includes(item));
  return next.length < (field.max ?? Infinity) ? [...next, value] : current;
}
export function updateAnswer(answers: Answers, id: string, values: string[]): Answers {
  const next = { ...answers, [id]: values };
  // Clear dependent answers when a reviewer changes an earlier branch.
  if (id === 'bookingChannel') delete next.platform;
  if (id === 'sameChannel') delete next.changeChannel;
  if (id === 'changes' && values[0] !== 'none' && next.sameChannel?.[0] === 'never') { delete next.sameChannel; delete next.changeChannel; }
  if (id === 'mainActivity') { delete next.activeHours; delete next.incidents; }
  if (id === 'problems') { delete next.activeHours; delete next.mainActivity; delete next.incidents; }
  return next;
}
export function questions(audience: Audience, answers: Answers): Question[] {
  const scale = (id: string, label: string, low: string, high: string, allowSkip = true) => field(id, label, [`1|1 — ${low}`, '2|2', '3|3', '4|4', `5|5 — ${high}`, ...(allowSkip ? ['na|Non applicabile', skip] : [])], { scale: true });
  if (audience === 'giocatori') {
    const sport = field('sport', 'Sport praticato negli ultimi 3 mesi', ['padel|Padel', 'tennis|Tennis', 'no|No'], { multi: true, exclusive: ['no'] });
    const sportHint = 'Considera sia le partite sia le lezioni. Puoi selezionare più risposte.';
    if (playsNoSport(answers)) return [{ number: '01', title: 'Negli ultimi 3 mesi hai giocato o seguito lezioni di padel o tennis?', hint: sportHint, fields: [sport] }];
    const channels = ['chat|WhatsApp / chat', 'phone|Telefonata alla segreteria', 'club_web|Sito / app del circolo', 'platform|Piattaforma esterna', 'in_person|Di persona'];
    const changed = answers.changes?.length && answers.changes[0] !== 'none';
    return [
      { number: '01', title: 'Negli ultimi 3 mesi hai giocato o seguito lezioni di padel o tennis?', hint: sportHint, fields: [sport] },
      { number: '02', title: 'Chi ha prenotato la tua ultima partita?', hint: 'Pensa all’ultima partita o lezione che hai fatto.', fields: [field('booker', 'Chi ha prenotato', ['me|Io', 'group|Un’altra persona del gruppo', 'club|La segreteria del circolo', 'coach|Il maestro / istruttore'])] },
      { number: '03', title: 'Attraverso quale canale è stata effettuata la prenotazione della tua ultima partita?', hint: 'Rispondi anche se non hai prenotato tu. Se non conosci il canale, puoi saltare la domanda.', fields: [
        field('bookingChannel', 'Canale di prenotazione', channels, { optional: true }),
        ...(answers.bookingChannel?.[0] === 'platform' ? [field('platform', 'Quale piattaforma?', ['playtomic|Playtomic', 'sportclubby|Sportclubby', 'wansport|Wansport', 'matchi|MATCHi', 'prenotauncampo|PrenotaUnCampo.eu', 'other|Altra piattaforma'], { other: 'other' })] : []),
      ] },
      { number: '04', title: 'Negli ultimi 3 mesi, quante prenotazioni hai cambiato o cancellato?', hint: 'Conta sia i cambi di orario sia le cancellazioni.', fields: [field('changes', 'Prenotazioni cambiate o cancellate', ['none|Nessuna', '1|1', '2_3|2–3', '4_plus|4 o più'])] },
      { number: '05', title: 'L’ultima volta che hai modificato una prenotazione, hai usato lo stesso canale della prenotazione iniziale?', hint: 'Se non conosci il canale iniziale, puoi saltare la domanda.', fields: [
        field('sameChannel', 'Stesso canale', ['yes|Sì', 'no|No', ...(changed ? [] : ['never|Non ho mai modificato una prenotazione'])], { optional: true }),
        ...(answers.sameChannel?.[0] === 'no' ? [field('changeChannel', 'Con quale canale hai chiesto la modifica?', channels)] : []),
      ] },
      { number: '06', title: 'Per l’ultima partita o lezione, quali comunicazioni hai ricevuto?', hint: '“Conferma” = prenotazione accettata; “promemoria” = messaggio ricevuto prima dell’appuntamento.', fields: [field('notices', 'Comunicazioni ricevute', ['both|Conferma e promemoria', 'confirmation|Solo conferma', 'reminder|Solo promemoria', 'neither|Nessuna delle due'])] },
      { number: '07', title: 'Negli ultimi 3 mesi, quali difficoltà hai incontrato nel prenotare o modificare una prenotazione?', hint: 'Puoi selezionare più risposte.', fields: [field('difficulties', 'Difficoltà incontrate', ['unavailable|Orario non disponibile', 'wrong_slot|Errore su data/orario', 'hard_change|Cambio o cancellazione difficili', 'none|Nessuna difficoltà', 'other|Altro'], { multi: true, exclusive: ['none'], other: 'other' })] },
      { number: '08', title: 'L’ultima volta che non potevi partecipare a una partita o lezione già organizzata, cosa hai fatto?', hint: 'Puoi selezionare più risposte.', fields: [field('absence', 'Cosa hai fatto', ['told_players|Ho avvisato i giocatori', 'contacted_club|Ho contattato il circolo / maestro', 'substitute|Ho cercato un sostituto', 'changed_booking|Ho modificato / cancellato la prenotazione', 'nothing|Non ho fatto nulla', 'never|Non mi è mai capitato'], { multi: true, exclusive: ['nothing', 'never'] })] },
      { number: '09', title: 'Per l’ultima partita organizzata con altre persone, come vi siete coordinati?', hint: 'Se fai solo lezioni individuali o non organizzi tu le partite, scegli l’ultima risposta.', fields: [field('coordination', 'Come vi siete coordinati', ['group_chat|Chat di gruppo', 'calls|Telefonate', 'app|App o piattaforma sportiva', 'club|Con l’aiuto del circolo', 'other|Altro', 'none|Non ho organizzato partite con altre persone'])] },
      { number: '10', title: 'Come hai conosciuto il circolo o i circoli dove giochi?', hint: 'Se frequenti più circoli, pensa a come hai scoperto quello principale.', fields: [field('discovery', 'Come hai conosciuto il circolo', ['friends|Amici / passaparola', 'web|Ricerca web / mappe', 'social|Social network', 'platform|Piattaforma sportiva o di prenotazione', 'ads|Pubblicità', 'nearby|Passando nelle vicinanze', 'other|Altro'])] },
      { number: '11', title: 'In fase di prenotazione, quali delle seguenti possibilità ti sarebbero più utili?', hint: 'Puoi selezionare più opzioni.', fields: [field('features', 'Possibilità più utili', ['availability|Vedere subito le disponibilità dei campi', 'instant_confirmation|Ricevere conferma immediata', 'self_service|Modificare o cancellare in autonomia', 'find_players|Trovare giocatori per completare una partita', 'reminder|Ricevere un promemoria', 'human|Contattare facilmente una persona', 'none|Nessuna in particolare', 'other|Altro'], { multi: true, exclusive: ['none'], other: 'other' })] },
      // After Q11 the three questions about the player share one closing screen.
      { number: '12', title: 'Grazie per le tue risposte.', hint: 'In conclusione ti chiediamo 3 domande su di te. La fascia d’età serve anche a verificare l’età minima per partecipare (14 anni); le altre due sono facoltative.', fields: [
        field('age', 'Qual è la tua fascia d’età?', ['under_14|Meno di 14 anni', '14_17|14–17', '18_24|18–24', '25_34|25–34', '35_44|35–44', '45_54|45–54', '55_64|55–64', '65_plus|65 anni o più']),
        field('sex', 'Sesso', ['female|Femminile', 'male|Maschile', 'other|Altro'], { optional: true }),
      ], texts: [
        { id: 'zone', label: 'In quale città o comune abiti?', placeholder: 'Es. Roma oppure Fiumicino', max: 80 },
        { id: 'district', label: 'In quale quartiere?', placeholder: 'Es. Prati, San Giovanni, Ostia. Non indicare via o numero civico.', max: 80 },
      ] },
    ];
  }
  const activities = ['messages|Rispondere alle richieste e seguire le conferme', 'booking|Inserire o aggiornare prenotazioni', 'cancellations|Gestire cancellazioni e sostituzioni', 'players|Trovare giocatori per le partite', 'levels|Valutare livelli e abbinamenti', 'admin|Prima nota, pagamenti e riconciliazioni', 'other|Un’altra attività'];
  return [
    { number: '01', title: 'Qual è il tuo ruolo e quanti campi ha il circolo?', hint: 'Non servono il nome del circolo né altre informazioni identificative.', fields: [field('role', 'Il tuo ruolo principale', ['owner|Titolare / socio', 'manager|Responsabile operativo', 'reception|Segreteria / prenotazioni', 'coach|Maestro / referente livelli', 'other|Altro ruolo']), field('courts', 'Campi da padel del circolo', ['1_2|1–2', '3_5|3–5', '6_9|6–9', '10_plus|10 o più'])] },
    { number: '02', title: 'Quali strumenti usate per prenotazioni e comunicazioni?', hint: 'Puoi indicarne più di uno, anche se svolgono funzioni diverse.', fields: [field('tools', 'Strumenti attuali', ['playtomic|Playtomic', 'management|Un altro gestionale / app di prenotazione', 'whatsapp|WhatsApp', 'phone|Telefono', 'email|Email', 'paper|Agenda cartacea / fogli di calcolo', 'other|Altri strumenti', 'none|Nessuno strumento'], { multi: true, exclusive: ['none', ] })] },
    { number: '03', title: 'Quali attività creano più difficoltà operative?', hint: 'Scegli al massimo due attività, pensando alle ultime 4 settimane. Anche nessuna difficoltà è una risposta utile.', fields: [field('problems', 'Attività problematiche', [...activities, 'none|Nessuna difficoltà rilevante'], { multi: true, max: 2, exclusive: ['none', ] })] },
    { number: '04', title: 'Quanto lavoro attivo richiede l’attività più impegnativa?', hint: 'In una settimana tipica delle ultime 4, somma le ore effettivamente lavorate dalle persone coinvolte. Escludi attesa e durata del turno.', fields: [...(answers.problems?.length && !answers.problems.some(v => ['none', ].includes(v)) ? [field('mainActivity', 'Quale delle attività indicate pesa di più?', activities.filter(item => answers.problems.includes(item.split('|')[0])))] : [field('mainActivity', 'A quale attività riferisci la stima?', [...activities, 'na|Nessuna / non applicabile'])]), field('activeHours', 'Ore di lavoro attivo a settimana', ['zero|Nessuna', 'under_1|Meno di 1 ora', '1_3|Da 1 a meno di 4 ore', '4_7|Da 4 a meno di 8 ore', '8_plus|8 ore o più', 'na|Non applicabile']), field('incidents', 'Nelle ultime 4 settimane, quante volte questa attività ha causato ritardi, errori o richieste non gestite?', ['zero|Mai', 'one|Una volta', '2_3|2–3 volte', '4_plus|4 o più volte', 'na|Non applicabile'])] },
    { number: '05', title: 'Quanto sei soddisfatto degli strumenti attuali?', hint: 'Considera nel complesso gli strumenti che usi nel tuo ruolo.', fields: [scale('satisfaction', 'Soddisfazione attuale', 'Per nulla soddisfatto', 'Molto soddisfatto', false)] },
    { number: '06', title: 'Quale operazione miglioreresti per prima?', hint: 'Scegli una sola priorità. Puoi aggiungere cosa dovrebbe migliorare o restare invariato.', fields: [field('priority', 'Prima priorità', [...activities, 'none|Non cambierei nulla al momento'])], detail: true },
    { number: '07', title: 'Se trovassimo una soluzione compatibile con i tuoi strumenti e con condizioni economiche chiare, quale passo valuteresti?', hint: 'La compatibilità non è verificata. La risposta indica solo un interesse dichiarato: non equivale a un impegno di acquisto.', fields: [field('interest', 'Possibile prossimo passo', ['demo|Vedere una dimostrazione pratica', 'technical|Verificare la compatibilità con il gestionale', 'offer|Valutare una proposta economica', 'later|Forse più avanti: non è una priorità', 'no|Non siamo interessati'])] },
  ];
}
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
export function validQuestion(question: Question, answers: Answers): boolean {
  return question.fields.every(field => {
    const values = answers[field.id] ?? [];
    if (values.length === 0) return !!field.optional;
    return values.every(value => field.options.some(option => option.value === value)) &&
      values.length <= (field.multi ? field.max ?? Infinity : 1) &&
      !(values.length > 1 && values.some(value => field.exclusive?.includes(value)));
  });
}

/** Text boxes visible for the current answers, with their length limit. */
export function textSlots(audience: Audience, answers: Answers): { id: string; max: number }[] {
  return questions(audience, answers).flatMap(question => [
    ...question.fields.filter(field => field.other && answers[field.id]?.includes(field.other)).map(field => ({ id: otherTextId(field.id), max: OTHER_TEXT_MAX })),
    ...(question.texts ?? []).map(text => ({ id: text.id, max: text.max })),
  ]);
}

/** Keeps only non-empty texts that belong to a visible box; used by the browser before sending. */
export function relevantTexts(audience: Audience, answers: Answers, texts: Texts): Texts {
  return Object.fromEntries(textSlots(audience, answers).map(slot => [slot.id, (texts[slot.id] ?? '').trim()]).filter(([, value]) => value));
}

/** Drops empty arrays left by optional or reset fields; used by the browser before sending. */
export function compactAnswers(answers: Answers): Answers {
  return Object.fromEntries(Object.entries(answers).filter(([, values]) => values.length > 0));
}

/** Server-side contract validation: answers must match every visible field and no other field. */
export function validAnswerSet(audience: Audience, answers: unknown, detail?: unknown, texts?: unknown): answers is Answers {
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return false;
  const input = answers as Record<string, unknown>;
  if (Object.values(input).some(value => !Array.isArray(value) || value.length === 0 || value.some(item => typeof item !== 'string'))) return false;
  const validInput = input as Answers;
  if (audience === 'giocatori' && isScreenedOut(validInput)) return false;
  const relevant = questions(audience, validInput);
  const fields = relevant.flatMap(question => question.fields);
  const required = fields.filter(field => !field.optional).map(field => field.id);
  const allowed = new Set(fields.map(field => field.id));
  if (Object.keys(input).some(key => !allowed.has(key)) || required.some(key => !Object.hasOwn(input, key))) return false;
  if (!relevant.every(question => validQuestion(question, validInput))) return false;
  if (texts !== undefined) {
    if (audience !== 'giocatori' || !texts || typeof texts !== 'object' || Array.isArray(texts)) return false;
    const slots = new Map(textSlots(audience, validInput).map(slot => [slot.id, slot.max]));
    for (const [key, value] of Object.entries(texts as Record<string, unknown>)) {
      const max = slots.get(key);
      if (!max || typeof value !== 'string' || !value.trim() || value !== value.trim() || value.length > max || CONTROL.test(value)) return false;
    }
  }
  if (audience === 'giocatori' && detail !== undefined) return false;
  if (detail !== undefined && (typeof detail !== 'string' || detail.length > 300 || CONTROL.test(detail))) return false;
  if (audience === 'circoli' && input.priority !== undefined && !Array.isArray(input.priority)) return false;
  return true;
}
