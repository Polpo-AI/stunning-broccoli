const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
function load(file, env = process.env) {
  const source = fs.readFileSync(file, 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const module = { exports: {} };
  new Function('module', 'exports', 'process', 'require', js)(module, module.exports, { env }, Module.createRequire(path.resolve(file)));
  return module.exports;
}
const q = load('lib/research/questions.ts');
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  try { return originalResolve.call(this, request, parent, isMain, options); }
  catch (error) {
    if (typeof request === 'string' && !path.extname(request) && parent?.filename) {
      const candidate = path.resolve(path.dirname(parent.filename), request + '.ts');
      if (fs.existsSync(candidate)) return candidate;
    }
    throw error;
  }
};
require.extensions['.ts'] = (mod, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  mod._compile(js, filename);
};
const intake = require('../lib/research/intake.ts');
const serverConfig = require('../lib/research/server-config.ts');

function validPlayerAnswers() {
  return { sport: ['padel'], booker: ['me'], bookingChannel: ['chat'], changes: ['1'], sameChannel: ['yes'], notices: ['both'], difficulties: ['unavailable', 'wrong_slot'], absence: ['told_players'], coordination: ['group_chat'], discovery: ['friends'], features: ['availability', 'reminder'], age: ['25_34'] };
}
function validClubAnswers() {
  return { role: ['owner'], sports: ['padel'], courts_padel: ['zero'], requestChannel: ['phone'], bookingTool: ['digital'], activities: ['none'], acquisition: ['unknown'], issues: ['none'] };
}
const fakeConfig = {
  enabled: true, databaseUrl: 'https://llbqoyucmvuijfobzryj.supabase.co', databaseKey: 'synthetic-service-key-for-tests',
  projectRef: 'llbqoyucmvuijfobzryj', hmacKey: 'synthetic-test-hmac-key-at-least-thirty-two-bytes',
  origins: ['https://polpo-ai.com'],
};
function request(url, body, options = {}) {
  const bytes = typeof body === 'string' ? body : JSON.stringify(body);
  return new Request(url || 'https://polpo-ai.com/api/research/test', { method: 'POST', headers: { Origin: 'https://polpo-ai.com', 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.20', ...options.headers }, body: bytes });
}
function idempotencyKey() { return 'b8e6e450-7278-4a3e-95b0-8d2a4047623b'; }
test('club survey shows the applicable questions and every offered choice validates', () => {
  assert.equal(q.questions('circoli', { sports: ['padel'], issues: ['cancellations'] }).length, 9);
  assert.equal(q.questions('giocatori', {}).length, 12);
  for (const audience of ['giocatori', 'circoli']) {
    for (const question of q.questions(audience, {})) {
      const answers = Object.fromEntries(question.fields.map(f => [f.id, [f.options[0].value]]));
      assert.ok(q.validQuestion(question, answers));
      for (const field of question.fields) {
        for (const option of field.options) assert.ok(q.validQuestion(question, { ...answers, [field.id]: [option.value] }));
        assert.equal(q.validQuestion(question, { ...answers, [field.id]: [] }), !!field.optional);
        assert.equal(q.validQuestion(question, { ...answers, [field.id]: ['invented'] }), false);
      }
    }
  }
});
test('player survey versions are separate from the club survey', () => {
  assert.equal(q.surveyVersion('giocatori'), 'padel-players-v5');
  assert.equal(q.surveyVersion('circoli'), 'padel-clubs-v6');
});
test('player branches: "No" ends the survey, platform and change channel open only on their answers', () => {
  assert.equal(q.questions('giocatori', { sport: ['no'] }).length, 1);
  assert.equal(q.validAnswerSet('giocatori', { sport: ['no'] }), false);
  const third = answers => q.questions('giocatori', answers)[2].fields.map(f => f.id);
  assert.deepEqual(third({}), ['bookingChannel']);
  assert.deepEqual(third({ bookingChannel: ['platform'] }), ['bookingChannel', 'platform']);
  const fifth = answers => q.questions('giocatori', answers)[4].fields;
  assert.deepEqual(fifth({ sameChannel: ['no'] }).map(f => f.id), ['sameChannel', 'changeChannel']);
  assert.ok(fifth({ changes: ['none'] })[0].options.some(o => o.value === 'never'));
  assert.ok(!fifth({ changes: ['2_3'] })[0].options.some(o => o.value === 'never'));
  assert.equal(q.updateAnswer({ bookingChannel: ['platform'], platform: ['matchi'] }, 'bookingChannel', ['chat']).platform, undefined);
  assert.equal(q.updateAnswer({ sameChannel: ['no'], changeChannel: ['chat'] }, 'sameChannel', ['yes']).changeChannel, undefined);
  assert.equal(q.updateAnswer({ sameChannel: ['never'] }, 'changes', ['1']).sameChannel, undefined);
  assert.deepEqual(q.updateAnswer({ sameChannel: ['never'] }, 'changes', ['none']).sameChannel, ['never']);
});
test('player exclusive answers and optional questions follow the questionnaire', () => {
  const all = q.questions('giocatori', {});
  const byId = id => all.flatMap(item => item.fields).find(f => f.id === id);
  assert.deepEqual(q.toggle(byId('difficulties'), ['unavailable'], 'none'), ['none']);
  // Q07 no longer offers "Risposta tardiva".
  assert.equal(byId('difficulties').options.some(o => o.value === 'late_reply'), false);
  assert.equal(q.validAnswerSet('giocatori', { ...validPlayerAnswers(), difficulties: ['late_reply'] }), false);
  assert.deepEqual(q.toggle(byId('absence'), ['told_players', 'substitute'], 'never'), ['never']);
  assert.deepEqual(q.toggle(byId('absence'), ['nothing'], 'substitute'), ['substitute']);
  assert.deepEqual(q.toggle(byId('features'), ['availability'], 'none'), ['none']);
  for (const id of ['bookingChannel', 'sameChannel', 'sex']) assert.equal(byId(id).optional, true);
  // Q01 is multiple choice with "No" exclusive; Q12 is required because it carries the minimum-age check.
  assert.equal(byId('sport').multi, true);
  assert.deepEqual(q.toggle(byId('sport'), ['padel'], 'tennis'), ['padel', 'tennis']);
  assert.deepEqual(q.toggle(byId('sport'), ['padel', 'tennis'], 'no'), ['no']);
  assert.equal(byId('age').optional, undefined);
  assert.equal(q.validAnswerSet('giocatori', { ...validPlayerAnswers(), sport: ['padel', 'tennis'] }), true);
  assert.equal(q.validAnswerSet('giocatori', { ...validPlayerAnswers(), sport: ['padel', 'no'] }), false);
  const noAge = validPlayerAnswers(); delete noAge.age;
  assert.equal(q.validAnswerSet('giocatori', noAge), false);
  assert.equal(q.validAnswerSet('giocatori', { ...validPlayerAnswers(), age: ['under_14'] }), false);
  assert.equal(q.isScreenedOut({ age: ['under_14'] }), true);
  assert.equal(q.questions('giocatori', { age: ['under_14'] }).length, 12);
  assert.equal(q.ageBandOf({ age: ['14_17'] }), '14_17');
  assert.equal(q.ageBandOf({ age: ['65_plus'] }), '18_plus');
  assert.equal(q.ageBandOf({ age: ['under_14'] }), null);
  assert.equal(q.ageBandOf({}), null);
  // Age, sex and zone share the closing screen after Q11.
  assert.deepEqual(all[11].fields.map(f => f.id), ['age', 'sex']);
  assert.deepEqual(all[11].texts.map(t => t.id), ['zone', 'district']);
  assert.equal(q.validAnswerSet('giocatori', validPlayerAnswers(), undefined, { zone: 'Roma', district: 'Prati' }), true);
  assert.equal(q.validAnswerSet('giocatori', validPlayerAnswers(), undefined, { district: 'x'.repeat(81) }), false);
  assert.match(all[11].title, /Grazie per le tue risposte/);
  assert.match(all[11].hint, /3 domande su di te/);
  assert.equal(q.validAnswerSet('giocatori', { ...validPlayerAnswers(), difficulties: ['none', 'unavailable'] }), false);
  assert.equal(q.validAnswerSet('giocatori', { ...validPlayerAnswers(), sameChannel: ['never'] }), false);
  const skipped = validPlayerAnswers(); delete skipped.bookingChannel; delete skipped.sameChannel;
  assert.equal(q.validAnswerSet('giocatori', skipped), true);
  assert.equal(q.validAnswerSet('giocatori', { ...validPlayerAnswers(), age: ['25_34'], sex: ['female'] }), true);
  assert.equal(q.validAnswerSet('giocatori', { ...validPlayerAnswers(), age: [] }), false);
  const missing = validPlayerAnswers(); delete missing.notices;
  assert.equal(q.validAnswerSet('giocatori', missing), false);
});
test('free texts are accepted only for a selected "Altro" or the zone, trimmed and within limits', () => {
  const answers = { ...validPlayerAnswers(), bookingChannel: ['platform'], platform: ['other'], difficulties: ['other'] };
  assert.equal(q.validAnswerSet('giocatori', answers, undefined, { platformOther: 'Club app', difficultiesOther: 'Pagamento', zone: 'Prati' }), true);
  assert.equal(q.validAnswerSet('giocatori', validPlayerAnswers(), undefined, { difficultiesOther: 'Pagamento' }), false);
  assert.equal(q.validAnswerSet('giocatori', validPlayerAnswers(), undefined, { zone: 'x'.repeat(81) }), false);
  assert.equal(q.validAnswerSet('giocatori', validPlayerAnswers(), undefined, { zone: ' Prati' }), false);
  assert.equal(q.validAnswerSet('giocatori', validPlayerAnswers(), undefined, { zone: '' }), false);
  assert.equal(q.validAnswerSet('giocatori', validPlayerAnswers(), undefined, { email: 'a@b.it' }), false);
  assert.equal(q.validAnswerSet('circoli', validClubAnswers(), '', { zone: 'Prati' }), false);
  assert.deepEqual(q.relevantTexts('giocatori', validPlayerAnswers(), { difficultiesOther: 'stale', zone: '  Ostia ' }), { zone: 'Ostia' });
  assert.deepEqual(q.compactAnswers({ a: ['x'], b: [] }), { a: ['x'] });
});

test('club branches expose only selected court sports, independent platforms and relevant consequences', () => {
  const full = { ...validClubAnswers(), sports: ['football','tennis','padel'], courts_tennis: ['one_two'], requestChannel: ['platform'], requestPlatform: ['playtomic'], bookingTool: ['platform'], toolPlatform: ['other'], issues: ['cancellations'], consequences: ['staff_time'] };
  const path = q.questions('circoli', full);
  assert.deepEqual(path.map(item => item.number), ['01','02','03','04','04a','05','05a','06','07','08','09']);
  const rows = path.find(item => item.number === '03').fields;
  assert.deepEqual(rows.map(f => f.label), ['Tennis','Padel']);
  assert.deepEqual(rows[0].options.map(o => o.label), ['0','1–2','3–4','Più di 4']);
  const texts = {toolPlatformOther:'Portale interno'};
  assert.equal(q.validAnswerSet('circoli', full, undefined, texts), true);
  const partial = { ...full }; delete partial.courts_tennis;
  assert.equal(q.validAnswerSet('circoli', partial, undefined, texts), false);
  const football = q.updateAnswer(full, 'sports', ['football']);
  assert.equal(q.validAnswerSet('circoli', football, undefined, texts), true);
  assert.equal(q.validAnswerSet('circoli', full), false);
  assert.equal(q.validAnswerSet('circoli', {...full, courts_pickleball:['zero']}, undefined, texts), false);
  const updated = q.updateAnswer(full, 'sports', ['football']);
  assert.equal(updated.courts_padel, undefined);
  assert.ok(!q.questions('circoli', updated).some(item => item.number === '03'));
  assert.equal(q.updateAnswer(full, 'requestChannel', ['phone']).requestPlatform, undefined);
  assert.equal(q.updateAnswer(full, 'bookingTool', ['digital']).toolPlatform, undefined);
  assert.equal(q.updateAnswer(full, 'issues', ['none']).consequences, undefined);
  // A different set of Q08 issues invalidates the Q09 answer; the same set in another order keeps it.
  assert.equal(q.updateAnswer(full, 'issues', ['incomplete_info']).consequences, undefined);
  assert.equal(q.updateAnswer(full, 'issues', ['cancellations', 'incomplete_info']).consequences, undefined);
  assert.deepEqual(q.updateAnswer({ ...full, issues: ['cancellations', 'overlaps'] }, 'issues', ['overlaps', 'cancellations']).consequences, ['staff_time']);
  assert.equal(q.validAnswerSet('circoli', {...validClubAnswers(), consequences:['staff_time']}), false);
  const activities = path.find(item => item.number === '06').fields[0];
  assert.deepEqual(q.toggle(activities, ['none'], 'lessons'), ['lessons']);
  assert.deepEqual(q.toggle(activities, ['lessons'], 'none'), ['none']);
});
test('production routes remain unavailable even with local override', () => {
  for (const env of [
    { NODE_ENV: 'production', VERCEL_ENV: 'production', RESEARCH_LOCAL_PREVIEW: '1' },
    { NODE_ENV: 'development', VERCEL_ENV: 'production' }, { NODE_ENV: 'production' },
  ]) assert.equal(load('lib/research/availability.ts', env).researchPreviewAvailable(), false);
  for (const env of [{ NODE_ENV: 'development' }, { VERCEL_ENV: 'preview' }, { NODE_ENV: 'production', RESEARCH_LOCAL_PREVIEW: '1' }]) assert.equal(load('lib/research/availability.ts', env).researchPreviewAvailable(), true);
});

test('server schema accepts current question branches and rejects unknown, missing, and incompatible data', () => {
  assert.equal(q.validAnswerSet('giocatori', validPlayerAnswers()), true);
  assert.equal(q.validAnswerSet('circoli', validClubAnswers()), true);
  assert.equal(q.validAnswerSet('giocatori', { ...validPlayerAnswers(), playtomicUse: ['matching'] }), false);
  assert.equal(q.validAnswerSet('giocatori', { ...validPlayerAnswers(), platform: ['playtomic'] }), false);
  assert.equal(q.validAnswerSet('giocatori', { ...validPlayerAnswers(), bookingChannel: ['playtomic'] }), false);
  assert.equal(q.validAnswerSet('giocatori', { ...validPlayerAnswers(), changeChannel: ['chat'] }), false);
  assert.equal(q.validAnswerSet('circoli', { ...validClubAnswers(), tools: ['none', 'whatsapp'] }), false);
  assert.equal(q.validAnswerSet('circoli', validClubAnswers(), 'x'.repeat(301)), false);
  assert.equal(q.validAnswerSet('circoli', validClubAnswers(), { text: 'no' }), false);
});

test('production collection gate requires project, secrets, privacy and retention flags', () => {
  assert.equal(serverConfig.readResearchConfig({}).enabled, false);
  const approved = {
    RESEARCH_SUPABASE_URL: 'https://llbqoyucmvuijfobzryj.supabase.co', RESEARCH_SUPABASE_PROJECT_REF: 'llbqoyucmvuijfobzryj',
    RESEARCH_SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service-role-key-at-least-twenty',
    RESEARCH_HMAC_KEY: 'synthetic-hmac-key-at-least-thirty-two-characters',
    RESEARCH_COLLECTION_ENABLED: 'true', RESEARCH_PUBLIC_ENABLED: 'true',
    RESEARCH_PRIVACY_APPROVED_VERSION: 'padel-research-privacy-v5', RESEARCH_RETENTION_JOB_VERIFIED: 'true',
  };
  assert.equal(serverConfig.readResearchConfig(approved).enabled, true);
  assert.equal(serverConfig.readResearchConfig({ ...approved, RESEARCH_LOCAL_ACTIVE_PREVIEW: '1', NODE_ENV: 'development' }).enabled, true);
  assert.equal(serverConfig.readResearchConfig({ ...approved, RESEARCH_LOCAL_ACTIVE_PREVIEW: '1', NODE_ENV: 'production' }).enabled, true);
  assert.equal(serverConfig.readResearchConfig({ ...approved, RESEARCH_LOCAL_ACTIVE_PREVIEW: '1', NODE_ENV: 'development', RESEARCH_ALLOWED_ORIGINS: 'https://polpo-ai.com' }).enabled, false);
  assert.equal(serverConfig.readResearchConfig({ ...approved, RESEARCH_SUPABASE_PROJECT_REF: 'polpo-padel-operational' }).enabled, false);
  assert.equal(serverConfig.readResearchConfig({ ...approved, RESEARCH_LOCAL_ACTIVE_PREVIEW: '1', POLPO_PADEL_PROJECT_REF: 'llbqoyucmvuijfobzryj' }).enabled, false);
  assert.equal(serverConfig.researchPublicEnabled({ NODE_ENV: 'production', VERCEL_ENV: 'production', RESEARCH_LOCAL_PREVIEW: '1' }), false);
});

test('response API stores seven answers without contact and confirms only after persistence', async () => {
  const saved = [];
  const service = intake.createResearchIntake(fakeConfig, {
    response: async payload => { saved.push(payload); return { code: 'accepted', response_id: '11111111-1111-4111-8111-111111111111' }; },
    contact: async () => { throw new Error('unexpected contact write'); },
  });
  const body = { audience: 'giocatori', surveyVersion: q.surveyVersion('giocatori'), answers: validPlayerAnswers(), ageConfirmed: true, ageBand: '18_plus', consentAccepted: true, privacyVersion: 'padel-research-privacy-v5', idempotencyKey: idempotencyKey(), website: '' };
  const response = await service.response(request('https://polpo-ai.com/api/research/responses', body));
  assert.equal(response.status, 202);
  assert.equal((await response.json()).status, 'saved');
  assert.equal(saved.length, 1);
  assert.equal(saved[0].priority_detail, null);
  assert.equal(JSON.stringify(saved[0]).includes('email'), false);
  assert.match(saved[0].idempotency_hash, /^[0-9a-f]{64}$/);
});

test('response API rejects origin, body, version, extra fields, incomplete and invalid branches', async () => {
  let calls = 0;
  const service = intake.createResearchIntake(fakeConfig, { response: async () => { calls++; return {}; }, contact: async () => ({}) });
  const base = { audience: 'giocatori', surveyVersion: q.surveyVersion('giocatori'), answers: validPlayerAnswers(), ageConfirmed: true, ageBand: '18_plus', consentAccepted: true, privacyVersion: 'padel-research-privacy-v5', idempotencyKey: idempotencyKey(), website: '' };
  assert.equal((await service.response(request('', base, { headers: { Origin: 'https://evil.example' } }))).status, 403);
  assert.equal((await service.response(request('', { ...base, extra: 1 }))).status, 422);
  assert.equal((await service.response(request('', { ...base, surveyVersion: 'padel-surveys-v1' }))).status, 422);
  assert.equal((await service.response(request('', { ...base, answers: { ...base.answers, playtomicUse: ['matching'] } }))).status, 422);
  const incomplete = { ...base.answers }; delete incomplete.notices;
  assert.equal((await service.response(request('', { ...base, answers: incomplete }))).status, 422);
  assert.equal((await service.response(request('', 'x'.repeat(17 * 1024)))).status, 413);
  assert.equal((await service.response(new Request('https://polpo-ai.com/api/research/test', { method: 'POST', headers: { Origin: 'https://polpo-ai.com', 'Content-Type': 'text/plain' }, body: 'x' }))).status, 400);
  assert.equal(calls, 0);
});

test('disabled backend never calls storage; storage errors do not report success or echo data', async () => {
  let calls = 0;
  const disabled = intake.createResearchIntake({ ...fakeConfig, enabled: false }, { response: async () => { calls++; return {}; }, contact: async () => ({}) });
  assert.equal((await disabled.response(request('', {}))).status, 503);
  const broken = intake.createResearchIntake(fakeConfig, { response: async () => { throw new Error('synthetic db failure with private payload'); }, contact: async () => ({}) });
  const body = { audience: 'giocatori', surveyVersion: q.surveyVersion('giocatori'), answers: validPlayerAnswers(), ageConfirmed: true, ageBand: '18_plus', consentAccepted: true, privacyVersion: 'padel-research-privacy-v5', idempotencyKey: idempotencyKey(), website: '' };
  const result = await broken.response(request('', body));
  assert.equal(result.status, 503);
  assert.equal((await result.text()).includes('synthetic db failure'), false);
  assert.equal(calls, 0);
});

test('duplicate retry is safe and changed payload with the same key is rejected', async () => {
  let firstHash;
  const service = intake.createResearchIntake(fakeConfig, {
    response: async input => {
      if (!firstHash) { firstHash = input.payload_hash; return { code: 'accepted', response_id: '22222222-2222-4222-8222-222222222222' }; }
      return input.payload_hash === firstHash ? { code: 'duplicate', response_id: '22222222-2222-4222-8222-222222222222' } : { code: 'conflict' };
    },
    contact: async () => ({}),
  });
  const body = { audience: 'giocatori', surveyVersion: q.surveyVersion('giocatori'), answers: validPlayerAnswers(), ageConfirmed: true, ageBand: '18_plus', consentAccepted: true, privacyVersion: 'padel-research-privacy-v5', idempotencyKey: idempotencyKey(), website: '' };
  const a = await service.response(request('', body));
  assert.equal(a.status, 202);
  const changed = { ...body, answers: { ...body.answers, booker: ['club'] } };
  // The fake store models the database conflict branch; input changes produce a different digest.
  const result = await service.response(request('', changed));
  assert.equal(result.status, 409);
});

test('rate-limit responses are explicit and do not claim a saved receipt', async () => {
  const service = intake.createResearchIntake(fakeConfig, {
    response: async () => ({ code: 'rate_limited' }),
    contact: async () => ({ code: 'rate_limited' }),
  });
  const responseBody = { audience: 'giocatori', surveyVersion: q.surveyVersion('giocatori'), answers: validPlayerAnswers(), ageConfirmed: true, ageBand: '18_plus', consentAccepted: true, privacyVersion: 'padel-research-privacy-v5', idempotencyKey: idempotencyKey(), website: '' };
  const limited = await service.response(request('', responseBody));
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get('retry-after'), '900');
  assert.equal((await limited.json()).status, undefined);
  const contactBody = { email: 'synthetic@example.test', researchContact: true, marketingOptIn: false, ageConfirmed: true, ageBand: '18_plus', consentAccepted: true, privacyVersion: 'padel-research-privacy-v5', idempotencyKey: idempotencyKey(), website: '' };
  assert.equal((await service.contact(request('', contactBody))).status, 429);
});

test('contact API requires a valid email and explicit independent purpose, and is isolated from response writes', async () => {
  let contactWrites = 0, responseWrites = 0;
  const purposes = [];
  const service = intake.createResearchIntake(fakeConfig, {
    response: async () => { responseWrites++; return {}; },
    contact: async value => { contactWrites++; purposes.push([value.research_contact, value.marketing_opt_in]); assert.equal(value.privacy_version, 'padel-research-privacy-v5'); return { code: 'accepted', contact_id: '33333333-3333-4333-8333-333333333333' }; },
  });
  const base = { email: 'research@example.test', researchContact: true, marketingOptIn: false, ageConfirmed: true, ageBand: '18_plus', consentAccepted: true, privacyVersion: 'padel-research-privacy-v5', idempotencyKey: idempotencyKey(), website: '' };
  assert.equal((await service.contact(request('', { ...base, email: 'bad' }))).status, 422);
  assert.equal((await service.contact(request('', { ...base, researchContact: false }))).status, 422);
  assert.equal((await service.contact(request('', base))).status, 202);
  const marketingRequest = { ...base, marketingOptIn: true, idempotencyKey: 'f5a6a394-6232-46a4-84dd-a112e851f167' };
  assert.equal((await service.contact(request('', marketingRequest))).status, 422);
  assert.equal(contactWrites, 1);
  assert.deepEqual(purposes, [[true, false]]);
  assert.equal(responseWrites, 0);
});

test('SQL migration isolates tables, enables RLS, limits grants, retains data, and suppresses small aggregate cells', () => {
  const sql = fs.readFileSync('supabase/migrations/20261105141357_create_padel_research_collection.sql', 'utf8');
  assert.match(sql, /create schema if not exists research_private/);
  assert.match(sql, /alter table research_private\.survey_responses enable row level security/i);
  assert.match(sql, /alter table research_private\.survey_contacts enable row level security/i);
  assert.match(sql, /revoke all on function public\.research_submit_response[\s\S]*from public, anon, authenticated/i);
  assert.match(sql, /interval '365 days'/);
  assert.match(sql, /interval '180 days'/);
  assert.match(sql, /cron\.schedule\([\s\S]*'padel-research-retention'[\s\S]*'17 3 \* \* \*'[\s\S]*research_delete_expired/i);
  assert.match(sql, /having count\(distinct r\.id\) >= 5/i);
  const contactTable = sql.match(/create table research_private\.survey_contacts \(([\s\S]*?)\n\);/i)?.[1] || '';
  assert.ok(contactTable);
  assert.doesNotMatch(contactTable, /foreign key|response_id|survey_response/i);
});

test('consent, privacy version and supported age bands are required before any write', async () => {
  const writes = [];
  const service = intake.createResearchIntake(fakeConfig, {response: async value => { writes.push(value); return {code:'accepted', response_id:'11111111-1111-4111-8111-111111111111'}; }, contact: async () => { throw Error('unexpected'); }});
  const base = {audience:'giocatori', surveyVersion:q.surveyVersion('giocatori'), answers:{...validPlayerAnswers(), age:['14_17']}, ageConfirmed:true, ageBand:'14_17', consentAccepted:true, privacyVersion:'padel-research-privacy-v5', idempotencyKey:idempotencyKey(), website:''};
  for (const change of [{consentAccepted:false}, {ageBand:'under_14'}, {ageBand:''}, {privacyVersion:'old'}, {ageConfirmed:false}, {ageBand:'18_plus'}, {answers:{...validPlayerAnswers(), age:['under_14']}}]) assert.equal((await service.response(request('',{...base,...change}))).status,422);
  assert.equal(writes.length,0);
  assert.equal((await service.response(request('',base))).status,202);
  assert.equal(writes[0].age_band,'14_17');
  assert.equal(writes[0].privacy_version,'padel-research-privacy-v5');
});
test('withdrawal validates origin and secret receipt, supports closed collection, and handles storage errors', async () => {
  const calls=[];
  const cfg={...fakeConfig, enabled:false};
  const store={rpc:async (name,body)=>{calls.push({name,body}); return {code:'revoked'};}};
  assert.equal((await intake.withdrawResearch(request('',{purpose:'response',code:'bad'}),cfg,store)).status,422);
  assert.equal((await intake.withdrawResearch(request('',{purpose:'response',code:idempotencyKey()},{headers:{Origin:'https://evil.test'}}),cfg,store)).status,403);
  assert.equal(calls.length,0);
  assert.equal((await intake.withdrawResearch(request('',{purpose:'response',code:idempotencyKey()}),cfg,store)).status,200);
  assert.match(calls[0].body.p_subject_hash,/^[0-9a-f]{64}$/);
  assert.equal(JSON.stringify(calls[0]).includes(idempotencyKey()),false);
  assert.equal((await intake.withdrawResearch(request('',{purpose:'response',code:idempotencyKey().toUpperCase()}),cfg,store)).status,200);
  assert.equal(calls[1].body.p_subject_hash,calls[0].body.p_subject_hash);
  assert.equal((await intake.withdrawResearch(request('',{purpose:'contact',code:idempotencyKey()}),cfg,{rpc:async()=>{throw Error('private');}})).status,503);
});


// Exercise the exact client contract against the real intake, rather than mocking a successful API reply.
test('both current browser payloads persist with the same questionnaire version', async () => {
  assert.equal(serverConfig.surveyVersion('giocatori'), q.surveyVersion('giocatori'));
  const saved=[];
  const service=intake.createResearchIntake(fakeConfig, {
    response:async record=>{saved.push(record);return {code:'accepted',response_id:idempotencyKey()};},
    contact:async()=>{throw Error('unexpected contact');},
  });
  for (const [audience,answers] of [['giocatori',validPlayerAnswers()],['circoli',validClubAnswers()]]) {
    for (const ageBand of audience === 'giocatori' ? ['14_17','18_plus'] : [null]) {
      const body={audience,answers:audience==='giocatori'?{...answers,age:[ageBand==='14_17'?'14_17':'25_34']}:answers,surveyVersion:q.surveyVersion(audience),...(ageBand ? {ageBand,ageConfirmed:true} : {}),consentAccepted:true,privacyVersion:'padel-research-privacy-v5',idempotencyKey:idempotencyKey(),website:''};
      const response=await service.response(request('',body));
      assert.equal(response.status,202,JSON.stringify(await response.json()));
      assert.equal(saved.at(-1).survey_version,q.surveyVersion(audience));
      assert.equal(saved.at(-1).age_band, ageBand ?? 'not_collected');
      if (audience === 'circoli') {
        assert.equal((await service.response(request('',{...body,ageConfirmed:true,ageBand:'18_plus'}))).status,422);
        const incomplete = { ...answers }; delete incomplete.courts_padel;
        assert.equal((await service.response(request('',{...body,answers:incomplete}))).status,422);
      }
      const outdated=await service.response(request('',{...body,surveyVersion:'padel-surveys-v2'}));
      assert.equal(outdated.status,422);
      assert.equal((await outdated.json()).code,'survey_version_outdated');
    }
  }
  assert.equal(saved.length,3);
});

test('player texts are stored apart from answers and enter the idempotency digest', async () => {
  const saved = [];
  const service = intake.createResearchIntake(fakeConfig, { response: async record => { saved.push(record); return { code: 'accepted', response_id: idempotencyKey() }; }, contact: async () => { throw Error('unexpected'); } });
  const answers = { ...validPlayerAnswers(), difficulties: ['other'] };
  const base = { audience: 'giocatori', surveyVersion: q.surveyVersion('giocatori'), answers, ageConfirmed: true, ageBand: '18_plus', consentAccepted: true, privacyVersion: 'padel-research-privacy-v5', idempotencyKey: idempotencyKey(), website: '' };
  assert.equal((await service.response(request('', { ...base, texts: { difficultiesOther: 'Pagamento', zone: 'Prati' } }))).status, 202);
  assert.deepEqual(saved[0].answer_texts, { difficultiesOther: 'Pagamento', zone: 'Prati' });
  assert.equal(JSON.stringify(saved[0].answers).includes('Prati'), false);
  assert.equal((await service.response(request('', base))).status, 202);
  assert.equal(saved[1].answer_texts, null);
  assert.notEqual(saved[0].payload_hash, saved[1].payload_hash);
  assert.equal((await service.response(request('', { ...base, texts: { featuresOther: 'x' } }))).status, 422);
  assert.equal((await service.response(request('', { ...base, answers: { sport: ['no'] } }))).status, 422);
  assert.equal(saved.length, 2);
});

test('contact accepts email or phone with optional name, adults only, and never both empty', async () => {
  const saved = [];
  const service = intake.createResearchIntake(fakeConfig, { response: async () => { throw Error('unexpected'); }, contact: async value => { saved.push(value); return { code: 'accepted', contact_id: idempotencyKey() }; } });
  const base = { researchContact: true, marketingOptIn: false, ageConfirmed: true, ageBand: '18_plus', consentAccepted: true, privacyVersion: 'padel-research-privacy-v5', idempotencyKey: idempotencyKey(), website: '' };
  assert.equal((await service.contact(request('', { ...base, phone: '+39 333 123 4567', name: 'Anna' }))).status, 202);
  assert.deepEqual([saved[0].email, saved[0].phone, saved[0].contact_name], [null, '+393331234567', 'Anna']);
  assert.equal((await service.contact(request('', { ...base, email: 'Synthetic@Example.test' }))).status, 202);
  assert.deepEqual([saved[1].email, saved[1].phone, saved[1].contact_name], ['synthetic@example.test', null, null]);
  for (const change of [{}, { email: '' }, { phone: 'abc' }, { phone: '12' }, { email: 'bad' }, { email: 'a@b.it', name: 'x'.repeat(81) }, { email: 'a@b.it', ageBand: '14_17' }, { email: 'a@b.it', phone: 3331234567 }]) {
    assert.equal((await service.contact(request('', { ...base, ...change }))).status, 422, JSON.stringify(change));
  }
  assert.equal((await service.contact(request('', { ...base, email: 'club@example.test', name: 'Nome Prova', clubName: 'Circolo prova', preferredTime: 'Mattina' }))).status, 202);
  assert.deepEqual([saved[2].club_name, saved[2].preferred_time], ['Circolo prova','Mattina']);
  // Il nome del referente è facoltativo anche senza invito: basta il nome del circolo.
  assert.equal((await service.contact(request('', { ...base, email: 'club@example.test', clubName: 'Circolo prova' }))).status, 202);
  assert.deepEqual([saved[3].club_name, saved[3].contact_name], ['Circolo prova', null]);
  for (const change of [{ clubName: '' }, { clubName: '   ' }, { clubName: 'x'.repeat(121) }]) {
    assert.equal((await service.contact(request('', { ...base, email: 'club@example.test', name: 'Nome Prova', ...change }))).status, 422, JSON.stringify(change));
  }
  assert.equal(saved.length, 4);
});

test('v5 migration is additive and keeps the deployed RPC signatures', () => {
  const sql = fs.readFileSync('supabase/migrations/20261202150000_player_survey_v5.sql', 'utf8');
  assert.doesNotMatch(sql, /\bdrop (table|function|column|view|schema)\b|\btruncate\b|^update\b|^delete\b/im);
  assert.match(sql, /'padel-surveys-v2', 'padel-surveys-v4', 'padel-players-v5'/);
  assert.match(sql, /add column answer_texts jsonb/);
  assert.match(sql, /check \(email is not null or phone is not null\)/);
  assert.match(sql, /p_age_band is distinct from '18_plus'/);
  assert.match(sql, /grant execute on function public\.research_submit_response\(text,text,jsonb,jsonb,text,text,text,text,text,text\) to service_role/);
  assert.match(sql, /grant execute on function public\.research_submit_contact\(text,text,text,boolean,boolean,text,text,text,text,text\) to service_role/);
});

test('both surveys open on the first question; only clubs see the question count', () => {
  assert.equal(q.startScreen('giocatori'), 'questions');
  assert.equal(q.startScreen('circoli'), 'questions');
  assert.equal(q.showsQuestionCount('giocatori'), false);
  assert.equal(q.showsQuestionCount('circoli'), true);
  const survey = fs.readFileSync('components/research/Survey.tsx', 'utf8');
  // The component takes its first screen from the helper and "Ricomincia" goes back there.
  assert.match(survey, /useState<Screen>\(startScreen\)/);
  assert.match(survey, /navigate\(startScreen\); \}/);
  // No focus or scroll jump on page load when the page opens on a question.
  assert.match(survey, /skipFocus = useRef\(startScreen === 'questions'\)/);
  assert.doesNotMatch(survey, /Inizia la ricerca/);
  // Clubs: the mockup intro (title, lead, privacy box on question 1) replaces the old welcome block.
  assert.doesNotMatch(survey, /!isPlayer && step === 0 && <div className="research-welcome">/);
  assert.match(survey, /Solo un questionario\. <span>Nessuna proposta commerciale\.<\/span>/);
  assert.match(survey, /firstQuestion && <aside className="club-privacy"[\s\S]*?href=\{policy\}/);
  assert.match(survey, /if \(skipFocus\.current\) \{ skipFocus\.current = false; return; \}/);
  // The player welcome keeps the age notice, the privacy link and the flyer's discount wording (no promise), without the question count.
  const welcome = survey.slice(survey.indexOf('research-welcome'), survey.indexOf('research-progress-label'));
  assert.match(welcome, /almeno 14 anni/);
  assert.match(welcome, /href=\{policy\}/);
  assert.match(welcome, /chiedi al tuo circolo se ci sono promozioni per chi risponde/);
  assert.doesNotMatch(survey, /ci stiamo lavorando/);
  const notice = fs.readFileSync('app/ricerca/informativa/page.tsx', 'utf8');
  assert.match(notice, /chiedi al tuo\. Polpo AI oggi non ha accordi con i circoli, quindi lo sconto non è garantito/);
  assert.doesNotMatch(welcome, /domande|\{total\}|Compilazione volontaria/);
  assert.doesNotMatch(survey, /aria-label="Fascia di età"/);
});

test('players see a bare progress bar only on the first 11 questions', () => {
  assert.deepEqual(q.progressFor('giocatori', 0, 12), { value: 0, max: 11, label: false });
  assert.deepEqual(q.progressFor('giocatori', 10, 12), { value: 10, max: 11, label: false });
  assert.equal(q.progressFor('giocatori', 11, 12), null);
  assert.deepEqual(q.progressFor('circoli', 3, 7), { value: q.clubPercent(3, 7), max: 100, label: true });
  const survey = fs.readFileSync('components/research/Survey.tsx', 'utf8');
  assert.match(survey, /progressFor\(audience, step, total\)/);
  assert.match(survey, /\{progress\?\.label && <div className="research-progress-label">/);
  assert.match(survey, /\{progress\.value\}% completato/);
});

test('club percentage grows faster at the start, never goes back as the step advances and stays below 100 before the review', () => {
  for (const total of [6, 7, 8, 9, 10]) {
    const values = Array.from({ length: total }, (_, step) => q.clubPercent(step, total));
    for (let i = 1; i < values.length; i++) assert.ok(values[i] > values[i - 1], `${total}: ${values}`);
    assert.ok(values[0] > 0 && values.at(-1) <= 98, `${total}: ${values}`);
    // First steps worth more than last steps.
    assert.ok(values[1] - values[0] > values.at(-1) - values.at(-2), `${total}: ${values}`);
  }
});


test('Le survey circoli e giocatori condividono Aurora', () => {
  const css = fs.readFileSync('app/ricerca/giocatori/aurora.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const selectors = [];
  css.replace(/([^{};]+)\{/g, (_, sel) => { selectors.push(sel.trim()); return _; });
  const rules = selectors.filter(sel => sel && !/^(from|to|\d+%)$/.test(sel) && !sel.startsWith('@'));
  assert.ok(rules.length > 20);
  const topLevel = sel => { const out = ['']; let depth = 0; for (const ch of sel) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && depth === 0) out.push(''); else out[out.length - 1] += ch; } return out; };
  for (const sel of rules) for (const part of topLevel(sel)) assert.match(part.trim(), /^\.research(--aurora|-band)\b/, part);
  assert.match(fs.readFileSync('app/ricerca/giocatori/page.tsx', 'utf8'), /import '\.\/aurora\.css'/);
  for (const other of ['app/ricerca/layout.tsx', 'app/layout.tsx']) assert.doesNotMatch(fs.readFileSync(other, 'utf8'), /aurora\.css/, other);
  const survey = fs.readFileSync('components/research/Survey.tsx', 'utf8');
  assert.match(fs.readFileSync('app/ricerca/circoli/page.tsx', 'utf8'), /giocatori\/aurora\.css/);
  assert.match(survey, /className="research research--aurora"/);
  assert.match(survey, /className="research-band" aria-hidden="true"/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  for (const img of ['campo-desktop', 'campo-mobile', 'racchette-desktop', 'racchette-mobile']) {
    const file = `public/ricerca/aurora/${img}.webp`;
    assert.ok(fs.statSync(file).size < 100_000, file);
  }
});

test('durante l’invio delle risposte la survey non si modifica, non torna indietro e non riparte', () => {
  const survey = fs.readFileSync('components/research/Survey.tsx', 'utf8');
  assert.match(survey, /Modifica domanda [^\n]+?disabled=\{sending\}/);
  assert.match(survey, /className="research-secondary" disabled=\{sending\} onClick=\{\(\) => \{ setStep\(last\); navigate\('questions'\); \}\}>Indietro/);

  assert.match(survey, /checked=\{consentAccepted\} disabled=\{sending\}/);
  assert.match(survey, /disabled=\{sending \|\| contactSending\} onClick=\{reset\}>Ricomincia la compilazione/);
});

test('club single-choice questions move on by themselves; "Altro", multi-choice and courts keep Continua where needed', () => {
  const survey = fs.readFileSync('components/research/Survey.tsx', 'utf8');
  assert.match(survey, /f\.other && \(isPlayer \|\| !!current\[f\.id\]\?\.includes\(f\.other\)\)/);
  assert.match(survey, /manual\(updatedQuestion, updated\)/);
  // Keyboard users explore radios with the arrows: only a pointer choice advances by itself.
  assert.match(survey, /onPointerDownCapture=\{\(\) => \{ pointerChoice\.current = true; \}\} onKeyDownCapture=\{\(\) => \{ pointerChoice\.current = false; \}\}/);
  assert.match(survey, /if \(!byPointer\) return;/);
  // Back or Modifica on an answered question: Continua confirms the same answer.
  assert.match(survey, /\(manual\(\) \|\| validQuestion\(question, answers\)\) && <button className="research-primary" type="submit">/);
  const path = q.questions('circoli', { sports: ['padel', 'tennis'], issues: ['cancellations'] });
  const role = path.find(item => item.number === '01').fields[0];
  assert.equal(role.multi, undefined);
  assert.equal(role.other, 'other');
  // Q03 has one single-choice row per sport: it advances only once every row is answered.
  const courts = path.find(item => item.number === '03');
  assert.equal(q.validQuestion(courts, { courts_padel: ['zero'] }), false);
  assert.equal(q.validQuestion(courts, { courts_padel: ['zero'], courts_tennis: ['one_two'] }), true);
});

test('club question 9 recalls the problems chosen at question 8', () => {
  const nine = q.questions('circoli', { sports: ['padel'], issues: ['empty_courts', 'cancellations'] }).find(item => item.number === '09');
  assert.equal(nine.title, 'Quali conseguenze si sono verificate per il circolo?');
  assert.deepEqual(nine.recall, ['Cancellazioni', 'Campi rimasti vuoti']);
  assert.equal(q.questions('circoli', { sports: ['padel'], issues: ['none'] }).some(item => item.number === '09'), false);
  const survey = fs.readFileSync('components/research/Survey.tsx', 'utf8');
  assert.match(survey, /In riferimento a:/);
  assert.match(survey, /della domanda precedente\./);
  // The recall is read with the title (focus lands on the h1) and is the scroll target on mobile.
  assert.match(survey, /aria-describedby=\{question\.recall\?\.length \? 'question-recall' : undefined\}/);
  assert.match(survey, /const target = recall\.current \?\? heading;/);
});

const notify = require('../lib/research/notify.ts');
const playerBody = () => ({ audience: 'giocatori', surveyVersion: q.surveyVersion('giocatori'), answers: validPlayerAnswers(), ageConfirmed: true, ageBand: '18_plus', consentAccepted: true, privacyVersion: 'padel-research-privacy-v5', idempotencyKey: idempotencyKey(), website: '' });
test('new responses trigger one team notification; duplicates, failures and rejections do not', async () => {
  for (const [code, expected] of [['accepted', 1], ['duplicate', 0], ['conflict', 0], ['rate_limited', 0]]) {
    const sent = [];
    const service = intake.createResearchIntake(fakeConfig, { response: async () => ({ code, response_id: '11111111-1111-4111-8111-111111111111' }), contact: async () => ({}) }, n => sent.push(n));
    await service.response(request('', playerBody()));
    assert.equal(sent.length, expected, code);
  }
  const sent = [];
  const broken = intake.createResearchIntake(fakeConfig, { response: async () => { throw Error('db'); }, contact: async () => ({}) }, n => sent.push(n));
  assert.equal((await broken.response(request('', playerBody()))).status, 503);
  assert.equal(sent.length, 0);
  const throwing = intake.createResearchIntake(fakeConfig, { response: async () => ({ code: 'accepted', response_id: '11111111-1111-4111-8111-111111111111' }), contact: async () => ({}) }, () => { throw Error('mail'); });
  assert.equal((await throwing.response(request('', playerBody()))).status, 202);
});
test('notification carries labelled answers and free texts for both surveys, never contact fields', async () => {
  let n;
  const service = intake.createResearchIntake(fakeConfig, { response: async () => ({ code: 'accepted', response_id: '11111111-1111-4111-8111-111111111111' }), contact: async () => ({}) }, value => { n = value; });
  const answers = { ...validPlayerAnswers(), difficulties: ['other'] };
  const texts = { difficultiesOther: 'Campo sempre pieno la sera' };
  await service.response(request('', { ...playerBody(), answers, texts }));
  assert.equal(n.audience, 'giocatori');
  assert.equal(n.privacyVersion, 'padel-research-privacy-v5');
  const text = notify.researchNotificationText(n);
  assert.match(text, /survey giocatori \(padel-players-v5\)/);
  assert.match(text, /Campo sempre pieno la sera/);
  const sportLabel = q.questions('giocatori', answers)[0].fields[0].options.find(o => o.value === 'padel').label;
  assert.ok(text.includes(sportLabel));
  assert.ok(!/@|\+39/.test(text.replace('info@polpo-ai.com', '')));
  const club = notify.researchNotificationText({ reference: 'abcdef0123456789', audience: 'circoli', surveyVersion: q.surveyVersion('circoli'), answers: validClubAnswers(), texts: null, detail: null, privacyVersion: 'padel-research-privacy-v5', acquiredAt: new Date('2026-12-15T10:00:00Z') });
  assert.match(club, /survey circoli \(padel-clubs-v6\)/);
  assert.match(club, /15\/12\/26, 11:00/);
});
test('notification goes to info@ through Resend with an idempotency key and fails closed without secrets', async () => {
  assert.equal(notify.readResearchMailConfig({}).enabled, false);
  assert.equal(notify.readResearchMailConfig({ POLPO_RESEND_API_KEY: 're_synthetic_key_123', POLPO_RESEND_FROM: 'not-an-email' }).enabled, false);
  const config = notify.readResearchMailConfig({ POLPO_RESEND_API_KEY: 're_synthetic_key_123', POLPO_RESEND_FROM: 'notifiche@polpo-ai.com' });
  assert.equal(config.enabled, true);
  assert.equal(config.to, 'info@polpo-ai.com');
  const n = { reference: '0123456789abcdef', audience: 'giocatori', surveyVersion: 'padel-players-v5', answers: validPlayerAnswers(), texts: null, detail: null, privacyVersion: 'padel-research-privacy-v5', acquiredAt: new Date() };
  const calls = [];
  assert.equal(await notify.sendResearchNotification(config, n, async () => true, async (url, init) => { calls.push({ url, init }); return new Response('{}', { status: 200 }); }), true);
  assert.equal(calls[0].url, 'https://api.resend.com/emails');
  assert.equal(calls[0].init.headers['Idempotency-Key'], 'polpo-research-0123456789abcdef');
  assert.deepEqual(JSON.parse(calls[0].init.body).to, ['info@polpo-ai.com']);
  assert.equal(await notify.sendResearchNotification(config, n, async () => true, async () => new Response('{}', { status: 500 })), false);
  assert.equal(await notify.sendResearchNotification(config, n, async () => true, async () => { throw Error('network'); }), false);
  // Global cap: over the limit, or if the check fails, no email.
  assert.equal(await notify.sendResearchNotification(config, n, async () => false, async () => { throw Error('unexpected'); }), false);
  assert.equal(await notify.sendResearchNotification(config, n, async () => { throw Error('db'); }, async () => { throw Error('unexpected'); }), false);
  assert.equal(await notify.sendResearchNotification({ ...config, enabled: false }, n, async () => true, async () => { throw Error('unexpected'); }), false);
});
test('response withdrawal asks the team to delete the matching email after the rate-limited RPC', async () => {
  const cfg = fakeConfig;
  let reference;
  const service = intake.createResearchIntake(cfg, { response: async () => ({ code: 'accepted', response_id: '11111111-1111-4111-8111-111111111111' }), contact: async () => ({}) }, n => { reference = n.reference; });
  await service.response(request('', playerBody()));
  assert.match(reference, /^[0-9a-f]{16}$/);
  const order = [];
  const store = { rpc: async () => { order.push('rpc'); return { code: 'revoked', email_notified: true }; } };
  const mail = { config: { enabled: true, resendKey: 'x', from: 'a@b.it', to: 'info@polpo-ai.com' }, send: async (_c, ref) => { order.push(['mail', ref]); return true; } };
  assert.equal((await intake.withdrawResearch(request('', { purpose: 'response', code: idempotencyKey().toUpperCase() }), cfg, store, mail)).status, 200);
  assert.deepEqual(order, ['rpc', ['mail', reference]]);
  order.length = 0;
  assert.equal((await intake.withdrawResearch(request('', { purpose: 'contact', code: idempotencyKey() }), cfg, store, mail)).status, 200);
  assert.deepEqual(order, ['rpc']);
  order.length = 0;
  const failing = { ...mail, send: async () => false };
  assert.equal((await intake.withdrawResearch(request('', { purpose: 'response', code: idempotencyKey() }), cfg, store, failing)).status, 503);
  assert.deepEqual(order, ['rpc']);
  order.length = 0;
  assert.equal((await intake.withdrawResearch(request('', { purpose: 'response', code: idempotencyKey() }), cfg, { rpc: async () => ({ code: 'rate_limited' }) }, mail)).status, 429);
  assert.deepEqual(order, []);
  // Unknown or pre-v3 codes: same public reply, no email.
  assert.equal((await intake.withdrawResearch(request('', { purpose: 'response', code: idempotencyKey() }), cfg, { rpc: async () => { order.push('rpc'); return { code: 'revoked', email_notified: false }; } }, mail)).status, 200);
  assert.deepEqual(order, ['rpc']);
  assert.equal((await intake.withdrawResearch(request('', { purpose: 'response', code: idempotencyKey() }), cfg, store, { ...failing, config: { ...mail.config, enabled: false } })).status, 200);
  const calls = [];
  assert.equal(await notify.sendResearchWithdrawalNotice({ ...mail.config, resendKey: 're_synthetic_key_123' }, reference, async (url, init) => { calls.push(JSON.parse(init.body)); return new Response('{}'); }), true);
  assert.ok(calls[0].subject.includes(reference) && calls[0].text.includes(reference));
});
test('HTML notification is a table with escaped participant text and is sent alongside the text body', async () => {
  const n = { reference: 'fedcba9876543210', audience: 'giocatori', surveyVersion: 'padel-players-v5', answers: { ...validPlayerAnswers(), difficulties: ['other'] }, texts: { difficultiesOther: '<script>x</script> & "q"' }, detail: null, privacyVersion: 'padel-research-privacy-v5', acquiredAt: new Date('2026-12-15T10:00:00Z') };
  const html = notify.researchNotificationHtml(n);
  assert.match(html, /<table/);
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;x&lt;/script&gt; &amp; &quot;q&quot;'));
  assert.equal((html.match(/<tr/g) || []).length, q.questions('giocatori', n.answers).length);
  const calls = [];
  await notify.sendResearchNotification({ enabled: true, resendKey: 're_synthetic_key_123', from: 'a@b.it', to: 'info@polpo-ai.com' }, n, async () => true, async (_u, init) => { calls.push(JSON.parse(init.body)); return new Response('{}'); });
  assert.ok(calls[0].html.includes('<table') && calls[0].text.includes('Altro (testo)'));
});

// Team Hub #195: elenco dei recapiti dei circoli solo con il token giusto, solo i campi necessari, mai in cache.
test('export recapiti circoli per Team Hub: token, campi e errori', async () => {
  const hub = require('../lib/research/hub-export.ts');
  const secret = 'x'.repeat(40);
  const contact = { id: '00000000-0000-4000-8000-000000000001', club_name: 'Circolo', contact_name: 'Nome', email: 'a@b.it', phone: '+39061234567', acquired_at: '2026-12-16T10:00:00Z' };
  const calls = [];
  const store = { rpc: async (name, body) => { calls.push([name, body]); return { contacts: [contact], generated_at: '2026-12-17T03:00:00Z' }; } };
  const req = auth => new Request('https://polpo-ai.com/api/internal/research-club-contacts', { headers: auth ? { Authorization: auth } : {} });
  for (const bad of [null, 'Bearer ' + 'y'.repeat(40), 'Bearer ' + secret + 'z', secret]) {
    const r = await hub.exportClubContacts(req(bad), secret, store);
    assert.equal(r.status, 401);
  }
  assert.equal((await hub.exportClubContacts(req('Bearer short'), 'short', store)).status, 401, 'segreto troppo corto: mai valido');
  assert.equal(calls.length, 0);
  const ok = await hub.exportClubContacts(req('Bearer ' + secret), secret, store);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await ok.json(), { contacts: [contact], completed_invites: [], generated_at: '2026-12-17T03:00:00Z' });
  assert.deepEqual(calls, [['research_club_contacts_for_hub', {}]]);
  assert.equal((await hub.exportClubContacts(req('Bearer ' + secret), secret, null)).status, 503);
  // ?survey=beauty legge solo l'elenco beauty; un valore sconosciuto non ricade mai sui circoli.
  const beauty = q => new Request('https://polpo-ai.com/api/internal/research-club-contacts?survey=' + q, { headers: { Authorization: 'Bearer ' + secret } });
  assert.equal((await hub.exportClubContacts(beauty('beauty'), secret, store)).status, 200);
  assert.deepEqual(calls.at(-1), ['research_beauty_contacts_for_hub', {}]);
  assert.equal((await hub.exportClubContacts(beauty('altro'), secret, store)).status, 400);
  assert.equal(calls.length, 2);
  const broken = { rpc: async () => { throw new Error('boom'); } };
  assert.equal((await hub.exportClubContacts(req('Bearer ' + secret), secret, broken)).status, 503);
  const sql = fs.readFileSync('supabase/migrations/20261217030000_research_club_contacts_for_hub.sql', 'utf8');
  assert.match(sql, /c\.club_name is not null and c\.research_contact and c\.expires_at > now\(\)/);
  assert.match(sql, /revoke all on function public\.research_club_contacts_for_hub\(\) from public, anon, authenticated/);
  assert.doesNotMatch(sql, /marketing_opt_in|answers|idempotency_hash/);
});

// Team Hub #195 (scelta di Davide 17/12): codice invito nel frammento del link, risposte anonime.
test('codice invito: formato, frammento del link e nessun legame con le risposte', async () => {
  const invite = require('../lib/research/invite.ts');
  assert.equal(invite.inviteCode(' 7k2m9q4xab '), '7K2M9Q4XAB');
  for (const bad of ['7K2M9Q4XA', '7K2M9Q4XABC', '7K2M9Q4XIL', 'OOOOOOOOOO', 12, null]) assert.equal(invite.inviteCode(bad), null, String(bad));
  assert.equal(invite.inviteFromHash('#c=7k2m9q4xab'), '7K2M9Q4XAB');
  assert.equal(invite.inviteFromHash('#x=1&c=7K2M9Q4XAB'), '7K2M9Q4XAB');
  for (const bad of ['', '#c=7K2M9Q4XA', '#c=7K2M9Q4XABC', '#cc=7K2M9Q4XAB', '#c=7K2M9Q4XA!']) assert.equal(invite.inviteFromHash(bad), null, bad);

  const marked = [], responses = [];
  const store = {
    response: async value => { responses.push(value); return { code: 'accepted', response_id: '11111111-1111-4111-8111-111111111111' }; },
    contact: async () => { throw Error('unexpected'); },
    invite: async code => { marked.push(code); },
  };
  const service = intake.createResearchIntake(fakeConfig, store);
  const base = { audience: 'circoli', surveyVersion: q.surveyVersion('circoli'), answers: validClubAnswers(), consentAccepted: true, privacyVersion: 'padel-research-privacy-v5', idempotencyKey: idempotencyKey(), website: '' };
  assert.equal((await service.response(request('', { ...base, inviteCode: '7k2m9q4xab' }))).status, 202);
  assert.deepEqual(marked, ['7K2M9Q4XAB']);
  assert.doesNotMatch(JSON.stringify(responses[0]), /7K2M9Q4XAB/i, 'il codice non entra mai nella risposta');
  assert.equal((await service.response(request('', { ...base, inviteCode: 'NONVALIDO' }))).status, 422);
  const player = { audience: 'giocatori', surveyVersion: q.surveyVersion('giocatori'), answers: validPlayerAnswers(), ageConfirmed: true, ageBand: '18_plus', consentAccepted: true, privacyVersion: 'padel-research-privacy-v5', idempotencyKey: idempotencyKey(), website: '' };
  assert.equal((await service.response(request('', { ...player, inviteCode: '7K2M9Q4XAB' }))).status, 422, 'solo i circoli hanno il codice');
  assert.equal(marked.length, 1);
  // Review Codex PR #71 (security P2): un duplicato con un altro codice non marca nulla.
  const dupMarked = [];
  const dupStore = { ...store, response: async () => ({ code: 'duplicate', response_id: '11111111-1111-4111-8111-111111111111' }), invite: async code => { dupMarked.push(code); } };
  const dupService = intake.createResearchIntake(fakeConfig, dupStore);
  for (const code of ['ABCDEFGHJK', 'BCDEFGHJKM']) assert.equal((await dupService.response(request('', { ...base, inviteCode: code }))).status, 202);
  assert.deepEqual(dupMarked, []);
    // Se il «compilato» non si salva, la risposta resta salvata.
  const failing = intake.createResearchIntake(fakeConfig, { ...store, invite: async () => { throw Error('down'); } });
  assert.equal((await failing.response(request('', { ...base, inviteCode: '7K2M9Q4XAB' }))).status, 202);
});

test('circolo invitato: solo spunta e nome facoltativo, niente recapiti né circolo', async () => {
  const saved = [];
  const service = intake.createResearchIntake(fakeConfig, { response: async () => { throw Error('unexpected'); }, contact: async value => { saved.push(value); return { code: 'accepted', contact_id: idempotencyKey() }; } });
  const base = { inviteCode: '7k2m9q4xab', researchContact: true, marketingOptIn: false, ageConfirmed: true, ageBand: '18_plus', consentAccepted: true, privacyVersion: 'padel-research-privacy-v5', idempotencyKey: idempotencyKey(), website: '' };
  assert.equal((await service.contact(request('', base))).status, 202, 'senza nome');
  assert.deepEqual([saved[0].invite_code, saved[0].email, saved[0].phone, saved[0].contact_name, saved[0].club_name], ['7K2M9Q4XAB', null, null, null, undefined]);
  assert.equal((await service.contact(request('', { ...base, name: 'Anna' }))).status, 202);
  assert.equal(saved[1].contact_name, 'Anna');
  assert.notEqual(saved[0].payload_hash, saved[1].payload_hash);
  for (const change of [{ inviteCode: 'NONVALIDO' }, { email: 'a@b.it' }, { phone: '+393331234567' }, { clubName: 'Circolo' }, { preferredTime: 'Mattina' }, { researchContact: false }, { ageBand: '14_17' }]) {
    assert.equal((await service.contact(request('', { ...base, ...change }))).status, 422, JSON.stringify(change));
  }
  // Senza codice resta il modulo completo, che non porta mai un codice.
  const club = { email: 'club@example.test', name: 'Nome Prova', clubName: 'Circolo prova', researchContact: true, marketingOptIn: false, ageConfirmed: true, ageBand: '18_plus', consentAccepted: true, privacyVersion: 'padel-research-privacy-v5', idempotencyKey: idempotencyKey(), website: '' };
  assert.equal((await service.contact(request('', club))).status, 202);
  assert.equal(saved[2].invite_code, undefined);
  assert.equal(saved.length, 3);

  const calls = [];
  const client = Object.create(intake.ResearchStoreClient.prototype);
  client.rpc = async (name, body) => { calls.push([name, body]); return name === 'research_mark_invite' ? true : { code: 'accepted', contact_id: 'c1' }; };
  await client.contact({ ...saved[1] });
  await client.contact({ ...saved[2] });
  await client.invite('7K2M9Q4XAB');
  assert.deepEqual(calls.map(c => c[0]), ['research_submit_invite_contact', 'research_submit_club_contact', 'research_mark_invite']);
  assert.deepEqual(Object.keys(calls[0][1]).sort(), ['p_age_band', 'p_code', 'p_contact_name', 'p_idempotency_hash', 'p_ip_hash', 'p_payload_hash', 'p_privacy_version']);
  assert.equal(calls[0][1].p_code, '7K2M9Q4XAB');
  assert.equal(Object.keys(calls[1][1]).some(key => /invite/.test(key)), false, 'la RPC del recapito completo resta invariata');
  const survey = fs.readFileSync('components/research/Survey.tsx', 'utf8');
  assert.match(survey, /const invited = !isPlayer && !!invite;/);
  assert.match(survey, /researchContact && invited && <label>Nome \(facoltativo\)/);
  assert.match(survey, /researchContact && !invited && <>/);
});

test('migration codice invito: v5, tabella separata, RPC solo service_role, export con i codici compilati', () => {
  const sql = fs.readFileSync('supabase/migrations/20261217110000_research_invite_codes.sql', 'utf8');
  assert.match(sql, /create table research_private\.invite_completions \(\n  code text primary key check \(code ~ '\^\[0-9A-HJKMNP-TV-Z\]\{10\}\$'\),\n  completed_on date/);
  const table = sql.slice(sql.indexOf('create table research_private.invite_completions'), sql.indexOf(');', sql.indexOf('create table research_private.invite_completions')));
  assert.doesNotMatch(table, /response|answer|contact|timestamptz not null default now\(\),/, 'nessun legame con risposte o recapiti, nessun orario preciso');
  assert.match(sql, /alter table research_private\.invite_completions enable row level security/);
  for (const fn of ['research_mark_invite\\(text\\)', 'research_submit_invite_contact\\(text,text,text,text,text,text,text\\)']) {
    assert.match(sql, new RegExp(`revoke all on function public\\.${fn} from public, anon, authenticated`));
    assert.match(sql, new RegExp(`grant execute on function public\\.${fn} to service_role`));
  }
  assert.match(sql, /check \(email is not null or phone is not null or invite_code is not null\)/);
  assert.match(sql, /values \(null, null, nullif\(trim\(p_contact_name\), ''\), p_code, true, false,/);
  assert.match(sql, /where \(c\.club_name is not null or c\.invite_code is not null\) and c\.research_contact and c\.expires_at > now\(\)/);
  assert.match(sql, /delete from research_private\.invite_completions where expires_at<=now\(\)/);
  // Review Codex PR #71 (P1): la scadenza non deve conservare l'orario della compilazione.
  assert.match(table, /expires_at timestamptz not null default \(\(\(now\(\) at time zone 'Europe\/Rome'\)::date \+ interval '12 months 1 day'\) at time zone 'Europe\/Rome'\)/);
  assert.doesNotMatch(table, /default now\(\) \+ interval/);
  assert.match(sql, /'completed_invites', coalesce\(\(select jsonb_agg\(i\.code order by i\.code\)/);
  assert.match(sql, /'invite_code', c\.invite_code/);
  assert.match(sql, /if p_privacy_version in \('padel-research-privacy-v4', 'padel-research-privacy-v5'\) then/);
  assert.equal((sql.match(/'padel-research-privacy-v5'/g) || []).length >= 7, true);
  const survey = fs.readFileSync('components/research/Survey.tsx', 'utf8');
  assert.match(survey, /window\.history\.replaceState\(window\.history\.state, '', window\.location\.pathname \+ window\.location\.search\)/);
  assert.match(survey, /if \(audience === 'giocatori'\) return;/);
  const notice = fs.readFileSync('app/ricerca/informativa/page.tsx', 'utf8');
  assert.match(notice, /padel-research-privacy-v5/);
  assert.match(notice, /codice/);
});

test('migration nome facoltativo: RPC circoli richiede solo il nome del circolo, stessa firma e permessi', () => {
  const sql = fs.readFileSync('supabase/migrations/20261220160000_club_contact_name_optional.sql', 'utf8');
  assert.match(sql, /create or replace function public\.research_submit_club_contact\(/);
  assert.match(sql, /if nullif\(trim\(p_club_name\), ''\) is null then/);
  assert.doesNotMatch(sql, /nullif\(trim\(p_contact_name\), ''\) is null/);
  assert.match(sql, /revoke all on function public\.research_submit_club_contact\([^)]*\) from public, anon, authenticated;/);
  assert.match(sql, /grant execute on function public\.research_submit_club_contact\([^)]*\) to service_role;/);
  const survey = fs.readFileSync('components/research/Survey.tsx', 'utf8');
  assert.doesNotMatch(survey, /Nome e cognome/);
});

// Survey beauty: testo v0.3 del team, stesso stile e flusso dei circoli, informativa e approvazione separate.
const BEAUTY_PRIVACY = 'beauty-research-privacy-v1';
function validBeautyAnswers() {
  return { role: ['owner'], businessTypes: ['hair_salon'], employees: ['zero'], stations_hair_salon: ['1_3'], requestChannel: ['phone'], bookingTool: ['paper'], activities: ['none'], acquisition: ['referral'], issues: ['none'] };
}
test('beauty: domande, rami condizionali e risposte dipendenti', () => {
  const numbers = answers => q.questions('beauty', answers).map(item => item.number);
  assert.deepEqual(numbers({}), ['01', '02', '03', '04', '05', '06', '07', '08']);
  const full = { ...validBeautyAnswers(), businessTypes: ['hair_salon', 'massage_center'], stations_massage_center: ['zero'], requestChannel: ['platform'], requestPlatform: ['uala'], bookingTool: ['software'], toolPlatform: ['fresha'], issues: ['no_show'], consequences: ['unused'], unfilled: ['1_2'] };
  assert.deepEqual(numbers(full), ['01', '02', '03', '03a', '04', '04a', '05', '05a', '06', '07', '08', '09', '10']);
  assert.equal(q.validAnswerSet('beauty', full), true);
  assert.equal(q.validAnswerSet('beauty', validBeautyAnswers()), true);
  assert.deepEqual(q.questions('beauty', full)[3].fields.map(f => f.label), ['Postazioni parrucchiere / barbiere', 'Cabine per massaggi']);
  // La 9 compare anche con il solo «Altro»; la 10 solo con cancellazioni tardive o assenze.
  assert.deepEqual(numbers({ issues: ['other'] }).slice(-2), ['08', '09']);
  assert.ok(numbers({ issues: ['late_cancellations'] }).includes('10'));
  assert.equal(numbers({ issues: ['none'] }).includes('09'), false);
  for (const missing of ['stations_massage_center', 'requestPlatform', 'toolPlatform', 'consequences', 'unfilled']) {
    const partial = { ...full }; delete partial[missing];
    assert.equal(q.validAnswerSet('beauty', partial), false, missing);
  }
  assert.equal(q.updateAnswer(full, 'businessTypes', ['hair_salon']).stations_massage_center, undefined);
  assert.deepEqual(q.updateAnswer(full, 'businessTypes', ['hair_salon']).stations_hair_salon, ['1_3']);
  assert.equal(q.updateAnswer(full, 'issues', ['overlaps']).unfilled, undefined);
  assert.equal(q.updateAnswer(full, 'bookingTool', ['paper']).toolPlatform, undefined);
  assert.deepEqual(q.updateAnswer(full, 'bookingTool', ['platform']).toolPlatform, ['fresha']);
  const other = { ...validBeautyAnswers(), role: ['other'] };
  assert.equal(q.validAnswerSet('beauty', other), false, 'Altro va specificato');
  assert.equal(q.validAnswerSet('beauty', other, undefined, { roleOther: 'Consulente' }), true);
  assert.equal(q.surveyVersion('beauty'), 'beauty-v1');
  assert.equal(q.numberedQuestions('beauty'), 10);
  assert.equal(q.numberedQuestions('circoli'), 9);
});

test('beauty: si attiva solo con la sua informativa approvata, senza toccare le survey padel', () => {
  const approved = {
    RESEARCH_SUPABASE_URL: 'https://llbqoyucmvuijfobzryj.supabase.co', RESEARCH_SUPABASE_PROJECT_REF: 'llbqoyucmvuijfobzryj',
    RESEARCH_SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service-role-key-at-least-twenty', RESEARCH_HMAC_KEY: 'synthetic-hmac-key-at-least-thirty-two-characters',
    RESEARCH_COLLECTION_ENABLED: 'true', RESEARCH_PUBLIC_ENABLED: 'true', RESEARCH_PRIVACY_APPROVED_VERSION: 'padel-research-privacy-v5', RESEARCH_RETENTION_JOB_VERIFIED: 'true', VERCEL_ENV: 'production',
  };
  assert.equal(serverConfig.researchPublicEnabled(approved), true);
  assert.equal(serverConfig.researchPublicEnabled(approved, 'beauty'), false);
  const active = { ...approved, RESEARCH_BEAUTY_PRIVACY_APPROVED_VERSION: BEAUTY_PRIVACY };
  assert.equal(serverConfig.researchPublicEnabled(active, 'beauty'), true);
  assert.equal(serverConfig.researchPublicEnabled({ ...active, RESEARCH_COLLECTION_ENABLED: 'false' }, 'beauty'), false);
});

test('beauty: invio, codice invito e ricontatto con la propria informativa', async () => {
  const responses = [], contacts = [], marked = [];
  const store = {
    response: async value => { responses.push(value); return { code: 'accepted', response_id: '11111111-1111-4111-8111-111111111111' }; },
    contact: async value => { contacts.push(value); return { code: 'accepted', contact_id: 'c1' }; },
    invite: async (code, audience) => { marked.push([code, audience]); },
  };
  const body = { audience: 'beauty', surveyVersion: 'beauty-v1', answers: validBeautyAnswers(), consentAccepted: true, privacyVersion: BEAUTY_PRIVACY, idempotencyKey: idempotencyKey(), website: '' };
  const contact = { email: 'salone@example.test', clubName: 'Salone prova', researchContact: true, marketingOptIn: false, ageConfirmed: true, ageBand: '18_plus', consentAccepted: true, privacyVersion: BEAUTY_PRIVACY, idempotencyKey: idempotencyKey(), website: '' };
  const off = intake.createResearchIntake(fakeConfig, store);
  assert.equal((await off.response(request('', body))).status, 503);
  assert.equal((await off.contact(request('', contact))).status, 503);
  assert.equal(responses.length + contacts.length, 0);
  const service = intake.createResearchIntake({ ...fakeConfig, beautyEnabled: true }, store);
  assert.equal((await service.response(request('', { ...body, inviteCode: '7k2m9q4xab' }))).status, 202);
  assert.deepEqual([responses[0].audience, responses[0].survey_version, responses[0].age_band, responses[0].privacy_version], ['beauty', 'beauty-v1', 'not_collected', BEAUTY_PRIVACY]);
  assert.deepEqual(marked, [['7K2M9Q4XAB', 'beauty']]);
  assert.equal((await service.response(request('', { ...body, privacyVersion: 'padel-research-privacy-v5' }))).status, 422);
  assert.equal((await service.response(request('', { ...body, audience: 'circoli', surveyVersion: 'padel-clubs-v6', answers: validClubAnswers() }))).status, 422);
  assert.equal((await service.contact(request('', contact))).status, 202);
  assert.deepEqual([contacts[0].privacy_version, contacts[0].club_name], [BEAUTY_PRIVACY, 'Salone prova']);
  const { clubName: _omit, ...noName } = contact;
  assert.equal((await service.contact(request('', noName))).status, 422, 'il nome dell’attività serve');
  const calls = [];
  const client = Object.create(intake.ResearchStoreClient.prototype);
  client.rpc = async (name, args) => { calls.push([name, args]); return true; };
  await client.invite('7K2M9Q4XAB', 'beauty');
  await client.invite('7K2M9Q4XAB', 'circoli');
  assert.deepEqual(calls, [['research_mark_invite', { p_code: '7K2M9Q4XAB', p_survey: 'beauty' }], ['research_mark_invite', { p_code: '7K2M9Q4XAB' }]]);
  const text = notify.researchNotificationText({ reference: 'abcdef0123456789', audience: 'beauty', surveyVersion: 'beauty-v1', answers: validBeautyAnswers(), texts: null, detail: null, privacyVersion: BEAUTY_PRIVACY, acquiredAt: new Date('2026-12-28T10:00:00Z') });
  assert.match(text, /survey beauty \(beauty-v1\)/);
  assert.match(text, /Postazioni parrucchiere/);
});

test('beauty: migration additiva ed export dei circoli senza dati beauty', () => {
  const sql = fs.readFileSync('supabase/migrations/20261227200000_beauty_survey_v1.sql', 'utf8');
  assert.match(sql, /c\.privacy_version <> 'beauty-research-privacy-v1'/);
  assert.match(sql, /i\.survey = 'circoli'/);
  assert.match(sql, /revoke all on function public\.research_mark_invite\(text,text\) from public, anon, authenticated/);
  assert.doesNotMatch(sql, /drop table|truncate|drop column/i);
  const page = fs.readFileSync('app/ricerca/beauty/informativa/page.tsx', 'utf8');
  assert.match(page, /BEAUTY_PRIVACY_VERSION/);
  assert.doesNotMatch(page, /padel|circol/i);
});
