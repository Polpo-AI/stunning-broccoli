// Unit test della logica pura di lib/analytics.ts (consenso, ID, parametri senza dati personali).
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),ts=require('typescript');
const test=require('node:test'),assert=require('node:assert/strict');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'polpo-analytics-tests-'));
fs.writeFileSync(path.join(dir,'analytics.js'),ts.transpileModule(fs.readFileSync('lib/analytics.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText);
const a=require(path.join(dir,'analytics.js'));
const now=Date.UTC(2026,10,19);
const stored=(over={})=>JSON.stringify({v:a.CONSENT_VERSION,analytics:'granted',at:now-1000,...over});

test('consenso valido letto, scelte malformate o di altre versioni ignorate',()=>{
  assert.deepEqual(a.parseConsent(stored(),now),{v:a.CONSENT_VERSION,analytics:'granted',at:now-1000});
  assert.equal(a.parseConsent(stored({analytics:'denied'}),now).analytics,'denied');
  for(const raw of [null,'','{',stored({v:a.CONSENT_VERSION+1}),stored({analytics:'yes'}),stored({at:'ieri'}),stored({at:now+86400000})])assert.equal(a.parseConsent(raw,now),null,raw);
});
test('il banner torna dopo 6 mesi',()=>{
  assert.notEqual(a.parseConsent(stored({at:now-a.CONSENT_MAX_AGE_MS+60000}),now),null);
  assert.equal(a.parseConsent(stored({at:now-a.CONSENT_MAX_AGE_MS-1}),now),null);
});
test('ID dei tracker validati: un valore sbagliato spegne il tracker invece di caricare script strani',()=>{
  assert.equal(a.gaMeasurementId(' G-PCBG858X6H '),'G-PCBG858X6H');
  assert.equal(a.clarityProjectId('zfwo22z9op'),'zfwo22z9op');
  for(const v of [undefined,'','UA-123','G-<script>','G-PCBG858X6H"'])assert.equal(a.gaMeasurementId(v),null,v);
  for(const v of [undefined,'','zfw','zfwo22z9op/../x','ZFWO22Z9OP'])assert.equal(a.clarityProjectId(v),null,v);
});
test('percorsi riservati senza tracker',()=>{
  for(const p of ['/ricerca','/ricerca/giocatori','/contatti/prova','/contatti/prova/abc'])assert.equal(a.isPrivatePath(p),true,p);
  for(const p of ['/','/contatti','/ricercatore','/soluzioni'])assert.equal(a.isPrivatePath(p),false,p);
});
test('parametri degli eventi: niente email, telefoni, chiavi strane o testi lunghi',()=>{
  const clean=a.sanitizeParams({cta_text:'  Richiedi   la tua analisi ',email_text:'scrivi a mario@example.com',phone:'+39 333 123 4567',step:3,ok:true,'Bad-Key':'x',long:'x'.repeat(300),nan:NaN,skip:undefined});
  assert.deepEqual(clean,{cta_text:'Richiedi la tua analisi',step:3,ok:true,long:'x'.repeat(100)});
});
test('soglie di scroll inviate una volta sola',()=>{
  assert.deepEqual(a.crossedScrollThresholds(60,new Set()),[25,50]);
  assert.deepEqual(a.crossedScrollThresholds(95,new Set([25,50])),[75,90]);
  assert.deepEqual(a.crossedScrollThresholds(10,new Set()),[]);
});
test('trackEvent non invia niente senza consenso',()=>{
  const calls=[];global.window={location:{pathname:'/'},gtag:(...x)=>calls.push(x),__polpoAnalytics:{ga:'G-PCBG858X6H',granted:false}};
  a.trackEvent('cta_click',{cta_text:'x'});assert.equal(calls.length,0);
  window.__polpoAnalytics.granted=true;a.trackEvent('cta_click',{cta_text:'x'});assert.deepEqual(calls,[['event','cta_click',{cta_text:'x'}]]);
  window.location.pathname='/ricerca/giocatori';a.trackEvent('cta_click');assert.equal(calls.length,1);
  delete global.window;
});
test('link verso percorsi riservati riconosciuti per forzare un documento nuovo',()=>{
  const o='https://polpo-ai.com';
  assert.equal(a.privatePathOf('/ricerca/informativa',o),'/ricerca/informativa');
  assert.equal(a.privatePathOf('https://polpo-ai.com/contatti/prova?x=1',o),'/contatti/prova');
  for(const h of ['/contatti','https://altro.it/ricerca','mailto:info@polpo-ai.com','#contatti'])assert.equal(a.privatePathOf(h,o),null,h);
});
test('trackersLoaded vero solo dopo il caricamento di GA4 o Clarity',()=>{
  global.window={__polpoAnalytics:{granted:false}};assert.equal(a.trackersLoaded(),false);
  window.__polpoAnalytics.clarity='zfwo22z9op';assert.equal(a.trackersLoaded(),true);delete global.window;
});
test('URL inviati a GA4 senza query, frammento o referrer esterno completo',()=>{
  assert.equal(a.cleanPageUrl('https://polpo-ai.com/contatti?email=mario@example.com&tel=3331234567#x'),'https://polpo-ai.com/contatti');
  assert.equal(a.cleanPageUrl('https://user:pw@polpo-ai.com/a?b=1'),'https://polpo-ai.com/a');
  for(const v of ['','javascript:alert(1)','not a url'])assert.equal(a.cleanPageUrl(v),undefined,v);
  assert.deepEqual(a.cleanPageContext('https://polpo-ai.com/contatti?nome=Mario%20Rossi','https://www.google.com/search?q=mario+rossi'),{page_location:'https://polpo-ai.com/contatti',page_referrer:'https://www.google.com/'});
  assert.deepEqual(a.cleanPageContext('https://polpo-ai.com/metodo','https://polpo-ai.com/contatti?email=a@b.it'),{page_location:'https://polpo-ai.com/metodo',page_referrer:'https://polpo-ai.com/contatti'});
  assert.equal(a.cleanPageContext('https://polpo-ai.com/','').page_referrer,'');
});
test('parametri utm scartati come il resto della query: i valori sono testo libero',()=>{
  assert.equal(a.cleanPageUrl('https://polpo-ai.com/?utm_campaign=Mario%20Rossi&utm_term=333%2F123%2F4567&utm_source=linkedin'),'https://polpo-ai.com/');
});
test('page_view manuale con URL ripulito, mai senza consenso o nei percorsi riservati',()=>{
  const calls=[];global.window={location:{pathname:'/contatti',href:'https://polpo-ai.com/contatti?tel=3331234567'},gtag:(...x)=>calls.push(x),__polpoAnalytics:{ga:'G-PCBG858X6H',granted:false}};
  global.document={referrer:'',title:'Contatti'};
  a.trackPageView();assert.equal(calls.length,0);
  window.__polpoAnalytics.granted=true;a.trackPageView('https://polpo-ai.com/?email=a@b.it');
  assert.deepEqual(calls,[['set',{page_location:'https://polpo-ai.com/contatti',page_referrer:'https://polpo-ai.com/'}],['event','page_view',{page_location:'https://polpo-ai.com/contatti',page_referrer:'https://polpo-ai.com/',page_title:'Contatti'}]]);
  window.location={pathname:'/ricerca/giocatori',href:'https://polpo-ai.com/ricerca/giocatori'};a.trackPageView();assert.equal(calls.length,2);
  assert.equal(JSON.stringify(calls).includes('333'),false);
  delete global.window;delete global.document;
});
test('al caricamento: config senza page_view automatico e un solo page_view con URL e referrer ripuliti',()=>{
  const head={appendChild(){}};
  global.window={location:{href:'https://polpo-ai.com/contatti?tel=3331234567',pathname:'/contatti'}};
  global.document={referrer:'https://polpo-ai.com/?email=a@b.it',title:'Contatti',head,getElementById:()=>null,createElement:()=>({})};
  a.startAnalytics({ga:'G-PCBG858X6H',clarity:null});
  const layer=window.dataLayer.map(x=>Array.from(x));
  const config=layer.find(x=>x[0]==='config');
  assert.equal(config[2].page_location,'https://polpo-ai.com/contatti');
  assert.equal(config[2].page_referrer,'https://polpo-ai.com/');
  assert.equal(config[2].send_page_view,false);
  const views=layer.filter(x=>x[0]==='event'&&x[1]==='page_view');
  assert.deepEqual(views,[['event','page_view',{page_location:'https://polpo-ai.com/contatti',page_referrer:'https://polpo-ai.com/',page_title:'Contatti'}]]);
  assert.ok(layer.indexOf(views[0])>layer.indexOf(config));
  assert.equal(JSON.stringify(window.dataLayer.map(x=>Array.from(x))).match(/333|a@b/),null);
  delete global.window;delete global.document;
});
test('gli eventi dopo un cambio di percorso portano il contesto della pagina corrente, ripulito',()=>{
  const calls=[];global.window={location:{pathname:'/contatti',href:'https://polpo-ai.com/contatti?nome=Mario'},gtag:(...x)=>calls.push(x),__polpoAnalytics:{ga:'G-PCBG858X6H',granted:true}};
  global.document={referrer:'',title:'Contatti'};
  a.trackPageView('https://polpo-ai.com/?q=1');a.trackEvent('cta_click',{cta_text:'Invia'});
  assert.deepEqual(calls.at(-1),['event','cta_click',{cta_text:'Invia',page_location:'https://polpo-ai.com/contatti',page_referrer:'https://polpo-ai.com/'}]);
  delete global.window;delete global.document;
});
test('link classificati senza numeri, indirizzi o query',()=>{
  const o='https://polpo-ai.com';
  assert.deepEqual(a.classifyLink('https://wa.me/393762031767?text=Ciao',o),{kind:'whatsapp'});
  assert.deepEqual(a.classifyLink('https://api.whatsapp.com/send?phone=39333',o),{kind:'whatsapp'});
  assert.deepEqual(a.classifyLink('mailto:info@polpo-ai.com',o),{kind:'email'});
  assert.deepEqual(a.classifyLink('tel:+393331234567',o),{kind:'phone'});
  assert.deepEqual(a.classifyLink('/contatti?x=1',o),{kind:'contact',path:'/contatti'});
  assert.deepEqual(a.classifyLink('#contatti',o),{kind:'contact',path:'/contatti'});
  assert.deepEqual(a.classifyLink('/chatbot-whatsapp-prenotazioni-ristoranti/?utm_source=mario#faq',o),{kind:'internal',path:'/chatbot-whatsapp-prenotazioni-ristoranti'});
  assert.deepEqual(a.classifyLink('https://www.polpo-ai.com/settori',o),{kind:'internal',path:'/settori'});
  assert.deepEqual(a.classifyLink('https://example.com/a?b=c',o),{kind:'external'});
  for(const h of ['','#faq','javascript:alert(1)','http://[bad'])assert.equal(a.classifyLink(h,o).kind,'other',h);
});
