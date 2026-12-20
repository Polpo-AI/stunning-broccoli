// Browser -> real intake validation -> isolated in-memory store. No hosted writes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  try { return resolve.call(this, request, parent, isMain, options); }
  catch (error) {
    if (request.startsWith('.') && parent?.filename && !path.extname(request)) {
      const file = path.resolve(path.dirname(parent.filename), request + '.ts');
      if (fs.existsSync(file)) return file;
    }
    throw error;
  }
};
require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, file);
const { createResearchIntake } = require('../lib/research/intake.ts');
const { questions, surveyVersion } = require('../lib/research/questions.ts');
const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:3194';
const out = path.resolve(process.env.QA_OUTPUT || '../survey-submission-qa');
const fixtures = {
  giocatori: {sport:['padel'],booker:['me'],bookingChannel:['chat'],changes:['none'],sameChannel:['yes'],notices:['both'],difficulties:['none'],absence:['never'],coordination:['group_chat'],discovery:['friends'],features:['availability'],age:['25_34']},
  circoli: {role:['owner'],sports:['padel','tennis','football'],courts_tennis:['zero'],courts_padel:['three_four'],requestChannel:['platform'],requestPlatform:['matchi'],bookingTool:['other'],activities:['none'],acquisition:['unknown'],issues:['empty_courts'],consequences:['staff_time']},
};
(async () => {
  fs.mkdirSync(out, {recursive:true});
  const browser = await chromium.launch({channel:'msedge', headless:true});
  try {
    const context = await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
    const saved=[], contacts=[], errors=[], statuses=[];
    const intake=createResearchIntake({enabled:true,hmacKey:'synthetic-hmac-key-at-least-thirty-two-bytes',origins:[new URL(base).origin]}, {
      response:async record => {saved.push(record);return {code:'accepted',response_id:'11111111-1111-4111-8111-111111111111'};},
      contact:async record=>{contacts.push(record);return {code:'accepted',contact_id:'22222222-2222-4222-8222-222222222222'};},
    });
    await context.route('**/api/research/**', async route => {
      const pathname = new URL(route.request().url()).pathname;
      assert.ok(['/api/research/responses','/api/research/contacts'].includes(pathname));
      const receive = pathname.endsWith('/contacts') ? intake.contact : intake.response;
      const response=await receive(new Request(route.request().url(),{method:'POST',headers:{Origin:new URL(base).origin,'Content-Type':'application/json'},body:route.request().postData()}));
      statuses.push(response.status);
      await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
    });
    const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
    for (const audience of ['giocatori','circoli']) {
      await page.goto(`${base}/ricerca/${audience}`,{waitUntil:'networkidle'});
      if (audience === 'circoli') {
        assert.equal(await page.getByRole('combobox').count(),0);
        // No start button: the first question is already on screen, under the introduction.
        assert.equal(await page.getByRole('button',{name:'Inizia la ricerca'}).count(),0);
        await page.getByText('Polpo AI sta studiando come i circoli', {exact:false}).waitFor();
      }
      const answers=fixtures[audience];
      for (const question of questions(audience,answers)) {
        await page.getByRole('heading',{name:question.title,exact:true}).waitFor();
        if (audience === 'circoli' && question.number === '03') {
          assert.equal(await page.getByText('Facoltativa:', {exact:false}).count(),0);
          // One row answered out of two: no Continua button and no automatic advance yet.
          await page.locator('input[name="courts_tennis"][value="zero"]').check();
          await page.waitForTimeout(600);
          assert.equal(await page.locator('.research-actions button[type=submit]').count(),0);
          await page.getByRole('heading',{name:question.title,exact:true}).waitFor();
        }
        if (audience === 'circoli' && question.number === '09') {
          const recall = page.locator('.research-recall');
          await recall.getByText('In riferimento a:').waitFor();
          assert.deepEqual(await recall.locator('li').allTextContents(), ['Campi rimasti vuoti']);
        }
        if (audience === 'circoli' && question.number === '01') {
          // Keyboard choice (focus + Space): the question stays on screen and Continua appears.
          const role = question.fields[0];
          const other = role.options.find(option => option.value !== answers[role.id][0] && option.value !== role.other).value;
          await page.locator(`input[name="${role.id}"][value="${other}"]`).focus();
          await page.keyboard.press('Space');
          await page.waitForTimeout(600);
          await page.getByRole('heading',{name:question.title,exact:true}).waitFor();
          assert.equal(await page.locator(`input[name="${role.id}"][value="${other}"]`).isChecked(),true);
          assert.equal(await page.getByRole('button',{name:/Continua/}).count(),1);
        }
        for (const field of question.fields) {
          for (const value of answers[field.id] ?? []) await page.locator(`input[name="${field.id}"][value="${value}"]`).check();
        }
        if (audience === 'circoli' && question.number === '05') await page.getByRole('textbox', {name:'Specificare', exact:true}).fill('Calendario interno');
        // Clubs: single choices advance by themselves unless "Altro" is selected; players keep Continua on any field with "Altro".
        const manual = !!question.texts?.length || question.fields.some(field=>field.multi || field.optional || (field.other && (audience === 'giocatori' || (answers[field.id] ?? []).includes(field.other))));
        if (manual) await page.locator('.research-actions button[type=submit]').click();
        if (audience === 'circoli' && question.number === '01') {
          // Back from question 2: the answer is kept and Continua confirms it without changing it.
          await page.getByRole('heading',{name:questions(audience,answers)[1].title,exact:true}).waitFor();
          await page.getByRole('button',{name:'Indietro'}).click();
          await page.getByRole('heading',{name:question.title,exact:true}).waitFor();
          await page.getByRole('button',{name:/Continua/}).click();
        }
      }
      const submit=page.getByRole('button',{name:/Invia le risposte/});
      await submit.waitFor();assert.equal(await submit.isDisabled(),true);
      await page.getByRole('checkbox',{name:/Ho letto/}).check();
      await page.screenshot({path:path.join(out,`${audience}-review.png`),fullPage:true});
      await submit.click();
      await page.getByRole('heading',{name:audience === 'circoli' ? /Restare in contatto/ : /Ci racconti di più/}).waitFor();
      assert.deepEqual(saved.at(-1).answers,answers);
      assert.equal(saved.at(-1).survey_version,surveyVersion(audience));
      if (audience === 'circoli') {
        assert.deepEqual(saved.at(-1).answer_texts,{bookingToolOther:'Calendario interno'});
        assert.equal(saved.at(-1).age_band, 'not_collected');
        await page.getByRole('checkbox',{name:/Desidero essere ricontattato/}).check();
        await page.getByLabel('Nome (facoltativo)').fill('Nome sintetico');
        await page.getByLabel('Nome circolo').fill('Circolo sintetico');
        await page.getByLabel('Email o telefono').fill('club@example.invalid');
        await page.getByLabel('Fascia oraria preferita').fill('Mattina');
        await page.getByRole('button',{name:'Salva il recapito'}).click();
        await page.getByRole('status').filter({hasText:'salvato separatamente'}).waitFor();
        assert.equal(contacts[0].club_name, 'Circolo sintetico');
        assert.equal(contacts[0].preferred_time, 'Mattina');
      }
      await page.screenshot({path:path.join(out,`${audience}-accepted.png`),fullPage:true});
    }
    assert.deepEqual(statuses,[202,202,202]);assert.deepEqual(errors,[]);
    const report={base,statuses,errors,hostedWrites:0,validatedAudiences:['giocatori','circoli']};
    fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
