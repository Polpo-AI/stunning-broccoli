export type Audience = 'giocatori' | 'circoli' | 'beauty';
export type Answers = Record<string, string[]>;
/** Optional free-text answers, stored apart from the closed answers and never in the aggregate view. */
export type Texts = Record<string, string>;
export type Option = { value: string; label: string };
export type Field = { id: string; label: string; options: Option[]; multi?: boolean; max?: number; exclusive?: string[]; scale?: boolean; optional?: boolean; other?: string };
export type OpenText = { id: string; label: string; placeholder: string; max: number };
/** `recall` lists, above the title, the answers given to the previous question that this one refers to. */
export type Question = { number: string; title: string; hint: string; fields: Field[]; detail?: boolean; texts?: OpenText[]; recall?: string[] };
const options = (items: string[]): Option[] => items.map(item => { const [value, label] = item.split('|'); return { value, label }; });
const field = (id: string, label: string, items: string[], extra: Partial<Field> = {}): Field => ({ id, label, options: options(items), ...extra });
/** Both surveys open straight on the first question, with the introduction above it. */
export const startScreen = (_audience: Audience): 'intro' | 'questions' => 'questions';
/** Players are not told how many questions there are. */
export const showsQuestionCount = (audience: Audience) => audience !== 'giocatori';
/** Players see a bare progress bar (no number) on the first 11 questions only; clubs see count and percentage. */
export const PLAYER_PROGRESS_STEPS = 11;
/** Numbered questions shown as "Domanda X di N"; conditional ones (03a, 04a, 05a) keep the number of their parent. */
export const numberedQuestions = (audience: Audience) => audience === 'beauty' ? 10 : 9;
/**
 * Clubs: the bar and the percentage grow faster on the first questions and slower towards the end,
 * so the start feels quick. It never reads 100% before the review; "Domanda X di 9" stays exact.
 */
export function clubPercent(step: number, total: number): number {
  if (total <= 0) return 0;
  const fraction = Math.min(Math.max((step + 1) / (total + 1), 0), 1);
  return Math.min(98, Math.round(100 * (1 - Math.pow(1 - fraction, 1.7))));
}
export function progressFor(audience: Audience, step: number, total: number): { value: number; max: number; label: boolean } | null {
  if (audience !== 'giocatori') return { value: clubPercent(step, total), max: 100, label: true };
  if (step >= PLAYER_PROGRESS_STEPS) return null;
  return { value: step, max: PLAYER_PROGRESS_STEPS, label: false };
}
export const SURVEY_VERSIONS: Record<Audience, string> = { giocatori: 'padel-players-v5', circoli: 'padel-clubs-v6', beauty: 'beauty-v1' };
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
  if (id === 'sports') {
    for (const sport of ['tennis', 'padel', 'pickleball']) if (!values.includes(sport)) delete next['courts_' + sport];
  }
  if (id === 'requestChannel' && values[0] !== 'platform') delete next.requestPlatform;
  if (id === 'bookingTool' && !['platform', 'software'].includes(values[0])) delete next.toolPlatform;
  // Beauty: 3a follows the kinds of business, 10 only concerns late cancellations and no-shows.
  if (id === 'businessTypes') for (const [type] of BEAUTY_STATIONS) if (!values.includes(type)) delete next['stations_' + type];
  if (id === 'issues' && !values.some(value => BEAUTY_MISSED.includes(value))) delete next.unfilled;
  // Q09 asks about the consequences of the Q08 issues it recalls: any change to that set needs a fresh answer.
  if (id === 'issues' && [...(answers.issues ?? [])].sort().join() !== [...values].sort().join()) delete next.consequences;
  return next;
}
/** Beauty 3a: one row per kind of business chosen at question 2. */
const BEAUTY_STATIONS: [string, string][] = [['beauty_center', 'Cabine per trattamenti estetici'], ['hair_salon', 'Postazioni parrucchiere / barbiere'], ['nail_salon', 'Postazioni manicure / pedicure'], ['massage_center', 'Cabine per massaggi'], ['other', 'Altre postazioni']];
const BEAUTY_MISSED = ['late_cancellations', 'no_show'];
const BEAUTY_PLATFORMS = ['treatwell|Treatwell', 'fresha|Fresha', 'booksy|Booksy', 'uala|Uala'];
/** Beauty survey: text of «PolpoAI_Survey_Breve_Beauty_v03», plus «Nessuno» (3) and «Nessuno di questi» (8). */
function beautyQuestions(answers: Answers): Question[] {
  const stations = BEAUTY_STATIONS.filter(([type]) => answers.businessTypes?.includes(type));
  const issues = answers.issues ?? [];
  return [
    { number: '01', title: 'Quale ruolo ricopri nell’attività?', hint: '', fields: [field('role', '', ['owner|Titolare / socio / responsabile dell’attività', 'reception|Segreteria / reception', 'beautician|Estetista', 'hairdresser|Parrucchiere/a', 'other|Altro (specificare)'], { other: 'other' })] },
    { number: '02', title: 'Quale tipologia di attività svolgete?', hint: '', fields: [field('businessTypes', '', ['beauty_center|Centro estetico', 'hair_salon|Salone di parrucchieri / barbiere', 'nail_salon|Centro unghie (Nail Salon)', 'massage_center|Centro massaggi', 'other|Altro (specificare)'], { multi: true, other: 'other' })] },
    { number: '03', title: 'Quanti dipendenti lavorano nella vostra attività?', hint: 'Non contare titolari e soci.', fields: [field('employees', '', ['zero|Nessuno', '1_3|1–3', '4_6|4–6', '7_10|7–10', 'more_10|Più di 10'])] },
    ...(stations.length ? [{ number: '03a', title: 'Quante postazioni di lavoro sono disponibili nella vostra attività?', hint: 'Seleziona una fascia per ogni riga per continuare.', fields: stations.map(([type, label]) => field('stations_' + type, label, ['zero|0', '1_3|1–3', '4_6|4–6', '7_10|7–10', 'more_10|Più di 10'])) }] : []),
    { number: '04', title: 'Da quale canale arriva il maggior numero di richieste di appuntamento?', hint: '', fields: [field('requestChannel', '', ['phone|Telefono', 'chat|WhatsApp / altre chat', 'social|Social network (Instagram / Facebook)', 'own_web|Sito o app dell’attività', 'platform|Piattaforma esterna di prenotazione', 'in_person|Di persona', 'other|Altro (specificare)'], { other: 'other' })] },
    ...(answers.requestChannel?.[0] === 'platform' ? [{ number: '04a', title: 'Quale piattaforma?', hint: '', fields: [field('requestPlatform', '', [...BEAUTY_PLATFORMS, 'other|Altra piattaforma (specificare)'], { other: 'other' })] }] : []),
    { number: '05', title: 'Quale strumento usate principalmente per registrare gli appuntamenti?', hint: '', fields: [field('bookingTool', '', ['software|Software gestionale', 'platform|Piattaforma esterna di prenotazione', 'digital|Calendario digitale / foglio di calcolo', 'paper|Agenda cartacea', 'chat|WhatsApp / altre chat (appuntamenti registrati direttamente nelle conversazioni)', 'other|Altro (specificare)'], { other: 'other' })] },
    ...(['software', 'platform'].includes(answers.bookingTool?.[0] ?? '') ? [{ number: '05a', title: 'Quale gestionale o piattaforma utilizzate?', hint: '', fields: [field('toolPlatform', '', [...BEAUTY_PLATFORMS, 'other|Altro (specificare)'], { other: 'other' })] }] : []),
    { number: '06', title: 'Per quali altre attività usate questo strumento?', hint: '', fields: [field('activities', '', ['client_records|Gestione delle schede clienti', 'service_history|Storico dei servizi effettuati', 'reminders|Invio di conferme e promemoria', 'staff_availability|Gestione delle disponibilità del personale', 'waiting_lists|Gestione delle liste d’attesa', 'packages|Gestione di pacchetti e abbonamenti', 'payments|Pagamenti e incassi', 'other|Altro (specificare)', 'none|Nessun’altra attività'], { multi: true, other: 'other', exclusive: ['none'] })] },
    { number: '07', title: 'Quale canale ha portato più nuovi clienti negli ultimi 12 mesi?', hint: '', fields: [field('acquisition', '', ['referral|Passaparola / amici', 'web|Ricerca web / mappe', 'social|Social network', 'platforms|Piattaforma esterna di prenotazione', 'events|Eventi promozionali', 'other|Altro (specificare)', 'unknown|Non so'], { other: 'other' })] },
    { number: '08', title: 'Quali di questi problemi si sono verificati negli ultimi 3 mesi?', hint: '', fields: [field('issues', '', ['unanswered|Richieste di appuntamento rimaste senza risposta', 'interruptions|Interruzioni del servizio per rispondere ad altri clienti', 'overlaps|Sovrapposizioni o errori di orario', 'repeated_contacts|Numerosi messaggi o telefonate per concordare un appuntamento', 'staff_coordination|Difficoltà nel coordinare le disponibilità del personale', 'service_delays|Ritardo nell’erogazione dei servizi', 'late_cancellations|Cancellazioni con meno di 24 ore di preavviso', 'no_show|Clienti che non si sono presentati all’appuntamento', 'incomplete_info|Informazioni incomplete o errate sul servizio richiesto', 'other|Altro (specificare)', 'none|Nessuno di questi'], { multi: true, other: 'other', exclusive: ['none'] })] },
    ...(issues.some(issue => issue !== 'none') ? [{ number: '09', title: 'Pensando alle situazioni indicate nella domanda precedente, quali conseguenze si sono verificate per la vostra attività?', hint: '', fields: [field('consequences', '', ['staff_time|Il personale ha dovuto dedicare più tempo alla gestione degli appuntamenti', 'unused|Alcuni orari sono rimasti inutilizzati', 'lost_booking|Alcune richieste non si sono trasformate in appuntamenti', 'knock_on_delays|Si sono verificati ritardi negli appuntamenti successivi', 'overtime|È stato necessario prolungare l’orario di lavoro', 'complaint|Reclami o insoddisfazione dei clienti', 'other|Altro (specificare)', 'none|Nessuna conseguenza rilevante'], { multi: true, other: 'other', exclusive: ['none'] })] }] : []),
    ...(issues.some(issue => BEAUTY_MISSED.includes(issue)) ? [{ number: '10', title: 'Negli ultimi 30 giorni, quanti appuntamenti non siete riusciti a sostituire con altre prenotazioni a seguito di cancellazioni o di clienti che non si sono presentati?', hint: '', fields: [field('unfilled', '', ['none|Nessuno', '1_2|1–2', '3_5|3–5', 'more_5|Più di 5', 'unknown|Non so'])] }] : []),
  ];
}
export function questions(audience: Audience, answers: Answers): Question[] {
  if (audience === 'beauty') return beautyQuestions(answers);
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
  const courts = ['tennis','padel','pickleball'].filter(sport => answers.sports?.includes(sport));
  const issues = field('issues', '', ['unanswered|Richieste rimaste senza risposta', 'overlaps|Sovrapposizioni o errori di orario', 'repeated_contacts|Molti contatti per confermare o spostare', 'cancellations|Cancellazioni', 'empty_courts|Campi rimasti vuoti', 'incomplete_info|Informazioni incomplete o errate', 'none|Nessuna di queste'], { multi: true, exclusive: ['none'] });
  return [
    { number: '01', title: 'Quale ruolo ricopri nel circolo?', hint: '', fields: [field('role', '', ['owner|Proprietario/a o gestore/trice', 'reception|Segreteria / reception', 'director|Direttore sportivo / maestro', 'other|Altro'], { other: 'other' })] },
    { number: '02', title: 'Quali sport si praticano nel circolo?', hint: '', fields: [field('sports', '', ['padel|Padel', 'tennis|Tennis', 'pickleball|Pickleball', 'football|Calcio / calcetto', 'other|Altri sport'], { multi: true, other: 'other' })] },
    ...(courts.length ? [{ number: '03', title: 'Quanti campi sono disponibili nel circolo?', hint: 'Seleziona una fascia per ciascuno sport per continuare.', fields: courts.map(sport => field('courts_' + sport, sport[0].toUpperCase() + sport.slice(1), ['zero|0', 'one_two|1–2', 'three_four|3–4', 'more_four|Più di 4'])) }] : []),
    { number: '04', title: 'Da quale canale arriva il maggior numero di richieste di prenotazione?', hint: '', fields: [field('requestChannel', '', ['phone|Telefono', 'chat|WhatsApp / altre chat', 'club_web|Sito o app del circolo', 'platform|Piattaforma esterna', 'in_person|Di persona', 'other|Altro (specificare)'], { other: 'other' })] },
    ...(answers.requestChannel?.[0] === 'platform' ? [{ number: '04a', title: 'Quale piattaforma?', hint: '', fields: [field('requestPlatform', '', ['playtomic|Playtomic', 'sportclubby|Sportclubby', 'wansport|Wansport', 'matchi|MATCHi', 'prenotauncampo|PrenotaUnCampo.eu', 'other|Altra piattaforma'], { other: 'other' })] }] : []),
    { number: '05', title: 'Quale strumento usate principalmente per registrare le prenotazioni?', hint: '', fields: [field('bookingTool', '', ['platform|Piattaforma esterna di prenotazione', 'digital|Foglio o calendario digitale', 'paper|Agenda cartacea', 'other|Altro (specificare)'], { other: 'other' })] },
    ...(answers.bookingTool?.[0] === 'platform' ? [{ number: '05a', title: 'Quale piattaforma?', hint: '', fields: [field('toolPlatform', '', ['playtomic|Playtomic', 'sportclubby|Sportclubby', 'wansport|Wansport', 'matchi|MATCHi', 'prenotauncampo|PrenotaUnCampo.eu', 'other|Altra piattaforma'], { other: 'other' })] }] : []),
    { number: '06', title: 'Per quali altre attività usate questo strumento?', hint: '', fields: [field('activities', '', ['lessons|Lezioni e maestri', 'payments|Pagamenti', 'communications|Comunicazioni ai clienti', 'tournaments|Gestione dei tornei', 'other|Altro (specificare)', 'none|Nessun’altra attività'], { multi: true, other: 'other', exclusive: ['none'] })] },
    { number: '07', title: 'Quale canale ha portato più nuovi clienti negli ultimi 12 mesi?', hint: '', fields: [field('acquisition', '', ['referral|Passaparola / amici', 'web|Ricerca web / mappe', 'social|Social network', 'ads|Pubblicità', 'platforms|Piattaforme di prenotazione', 'events|Eventi / iniziative del circolo', 'unknown|Non so'])] },
    { number: '08', title: 'Quali di questi problemi si sono verificati negli ultimi 3 mesi?', hint: '', fields: [issues] },
    ...(answers.issues?.some(issue => issue !== 'none') ? [{ number: '09', title: 'Quali conseguenze si sono verificate per il circolo?', hint: '', recall: issues.options.filter(option => option.value !== 'none' && answers.issues?.includes(option.value)).map(option => option.label), fields: [field('consequences', '', ['staff_time|Il personale ha dovuto dedicare più tempo a gestire le prenotazioni', 'unused|Campo o lezione rimasti inutilizzati', 'lost_booking|Prenotazione non conclusa', 'complaint|Reclamo o insoddisfazione del cliente', 'none|Nessuna conseguenza rilevante'], { multi: true, exclusive: ['none'] })] }] : []),
  ];
}
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
export function validQuestion(question: Question, answers: Answers): boolean {
  return question.fields.every(field => {
    const values = answers[field.id] ?? [];
    if (values.length === 0) return !!field.optional;
    return new Set(values).size === values.length && values.every(value => field.options.some(option => option.value === value)) &&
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
    if (!texts || typeof texts !== 'object' || Array.isArray(texts)) return false;
    const slots = new Map(textSlots(audience, validInput).map(slot => [slot.id, slot.max]));
    for (const [key, value] of Object.entries(texts as Record<string, unknown>)) {
      const max = slots.get(key);
      if (!max || typeof value !== 'string' || !value.trim() || value !== value.trim() || value.length > max || CONTROL.test(value)) return false;
    }
  }
  if (detail !== undefined) return false;
  if (audience !== 'giocatori' && textSlots(audience, validInput).some(slot => !Object.hasOwn(texts ?? {}, slot.id))) return false;
  return true;
}
