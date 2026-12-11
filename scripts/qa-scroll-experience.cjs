// Eseguire contro una build locale già avviata. Playwright è fornito dall'operatore.
// POLPO_QA_URL, POLPO_QA_CHROMIUM e POLPO_QA_OUTPUT selezionano server, browser e cartella prove.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require(process.env.POLPO_PLAYWRIGHT_MODULE || 'playwright');

const base = new URL(process.env.POLPO_QA_URL || 'http://127.0.0.1:3001');
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(base.hostname), 'Serve un server locale');
const positions = [0, .2, .4, .6, .8, 1];
const report = { views: {}, routes: {}, consent: null, blockedRequests: [], errors: [] };
let output;

function instrument({ noWebGL }) {
  const metrics = { draws: 0, contextAttempts: 0, releasedBuffers: 0, invalidMatrix: false, invalidBuffer: false };
  window.polpoQAMetrics = metrics;
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function(type, ...args) {
    if (/webgl/i.test(type)) {
      metrics.contextAttempts++;
      if (noWebGL) return null;
    }
    return getContext.call(this, type, ...args);
  };
  if (noWebGL) return;
  const gl = window.WebGL2RenderingContext?.prototype;
  if (!gl) return;
  for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
    const original = gl[name];
    gl[name] = function(...args) {
      metrics.draws++;
      return original.apply(this, args);
    };
  }
  const matrix = gl.uniformMatrix4fv;
  gl.uniformMatrix4fv = function(location, transpose, values, ...args) {
    if (!values.every(Number.isFinite)) metrics.invalidMatrix = true;
    return matrix.call(this, location, transpose, values, ...args);
  };
  for (const name of ['bufferData', 'bufferSubData']) {
    const original = gl[name];
    gl[name] = function(...args) {
      const data = args[name === 'bufferData' ? 1 : 2];
      if (data instanceof Float32Array && !data.every(Number.isFinite)) metrics.invalidBuffer = true;
      return original.apply(this, args);
    };
  }
  const release = gl.deleteBuffer;
  gl.deleteBuffer = function(buffer) {
    metrics.releasedBuffers++;
    return release.call(this, buffer);
  };
}

async function view(browser, label, options = {}) {
  const { mobile, reduced, noJS, noWebGL } = options;
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: !!mobile, hasTouch: !!mobile, reducedMotion: reduced ? 'reduce' : 'no-preference',
    javaScriptEnabled: !noJS, deviceScaleFactor: 1, locale: 'it-IT',
  });
  await context.route('**/*', route => {
    const target = new URL(route.request().url());
    if (['http:', 'https:'].includes(target.protocol) && target.origin !== base.origin) {
      report.blockedRequests.push({ label, origin: target.origin });
      return route.abort();
    }
    return route.continue();
  });
  await context.addInitScript(instrument, { noWebGL });
  const page = await context.newPage();
  page.on('pageerror', error => report.errors.push({ label, error: error.message }));
  const response = await page.goto(base.href, { waitUntil: 'load' });
  assert.equal(response.status(), 200);
  assert.equal(await page.locator('h1').count(), 1);
  await page.evaluate(() => document.fonts.ready);
  return { context, page };
}

async function overflow(page) {
  const sizes = await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth, document.body.scrollWidth]);
  assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, `Larghezze discordanti: ${sizes}`);
}

async function consent(page, verify) {
  const decline = page.getByRole('button', { name: 'Rifiuta', exact: true });
  if (!(await decline.isVisible())) {
    if (verify) report.consent = 'Banner assente nella configurazione di build';
    return;
  }
  const accept = page.getByRole('button', { name: 'Accetta', exact: true });
  if (verify) {
    const style = el => {
      const css = getComputedStyle(el);
      return [css.color, css.backgroundColor, css.borderColor, css.fontWeight, el.clientHeight];
    };
    assert.deepEqual(await decline.evaluate(style), await accept.evaluate(style));
  }
  await decline.click();
  await decline.waitFor({ state: 'hidden' });
  if (verify) {
    await page.getByRole('button', { name: 'Preferenze cookie' }).click();
    await decline.waitFor({ state: 'visible' });
    await page.keyboard.press('Escape');
    await decline.waitFor({ state: 'hidden' });
    report.consent = 'Scelte equivalenti, rifiuto e riapertura dal footer verificati';
  }
}

async function drawCount(page) { return page.evaluate(() => window.polpoQAMetrics.draws); }
async function snapshot(page, name) { await page.screenshot({path: path.join(output, name + '.png'), timeout: 30000}); }

async function jump(page, progress) {
  await page.locator('#esperienza').evaluate((node, at) => {
    const rect = node.getBoundingClientRect();
    const top = rect.top + scrollY + at * (rect.height - node.querySelector('.pj-stage').offsetHeight);
    window.scrollTo({ top, behavior: 'instant' });
  }, progress);
  await page.waitForFunction(at => {
    const node = document.querySelector('#esperienza');
    const stored = getComputedStyle(node).getPropertyValue('--pj-progress').trim();
    return stored !== '' && Math.abs(Number(stored) - at) < .003;
  }, progress, { timeout: 10000 }).catch(async error => {
    const state = await page.locator('#esperienza').evaluate(node => ({
      top: node.getBoundingClientRect().top, height: node.offsetHeight, stage: node.querySelector('.pj-stage').offsetHeight,
      progress: getComputedStyle(node).getPropertyValue('--pj-progress'), chapter: node.dataset.chapter, mode: node.dataset.mode,
    }));
    throw new Error(`Posa ${progress}: ${JSON.stringify(state)}. ${error.message}`);
  });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  return page.locator('#esperienza').getAttribute('data-chapter');
}

async function performanceAtRest(page) {
  // Il numero di draw può ancora crescere nei primi frame mentre la camera raggiunge la posa.
  const deadline = Date.now() + 7000;
  while (Date.now() < deadline) {
    const begin = await drawCount(page);
    await page.waitForTimeout(300);
    if (begin === await drawCount(page)) return;
  }
  assert.fail('Il renderer continua a disegnare a scroll fermo');
}

async function reading(page) {
  const chapters = page.locator('#esperienza .pj-chapter');
  const total = await chapters.count();
  assert.equal(total, 4);
  for (const chapter of await chapters.all()) {
    assert.ok(await chapter.isVisible());
    const box = await chapter.boundingBox();
    assert.ok(box.width > 0 && box.height > 0);
  }
  await overflow(page);
}

async function wheelSequence(page) {
  await jump(page, 0);
  const span = await page.locator('#esperienza').evaluate(node => node.offsetHeight - node.querySelector('.pj-stage').offsetHeight);
  const session = await page.context().newCDPSession(page);
  await page.evaluate(() => {
    const node = document.querySelector('#esperienza');
    const stage = node.querySelector('.pj-stage');
    window.polpoQAFrames = [];
    let pending = 0;
    function sample() {
      pending = 0;
      const rect = node.getBoundingClientRect();
      const native = -rect.top / (rect.height - stage.offsetHeight);
      if (window.polpoQAFrames.length >= 8) return;
      if (native < (window.polpoQAFrames.length + 1) / 8 - .025) return;
      window.polpoQAFrames.push({
        native, progress: Number(getComputedStyle(node).getPropertyValue('--pj-progress')),
        atMs: performance.now(),
        chapter: node.dataset.chapter, draws: window.polpoQAMetrics.draws,
        opacity: [...node.querySelectorAll('.pj-chapter')].map(el => Number(getComputedStyle(el).opacity)),
      });
    }
    // Il listener dell'app ha già accodato il paint. Misuriamo la posa
    // aggiornata nello stesso frame, non lo stile del fotogramma precedente.
    function schedule() { if (!pending) pending = requestAnimationFrame(sample); }
    window.addEventListener('scroll', schedule, { passive: true });
    window.polpoQAStopFrames = () => {
      window.removeEventListener('scroll', schedule);
      cancelAnimationFrame(pending);
    };
  });
  const starting = performance.now();
  try {
    await session.send('Input.synthesizeScrollGesture', {
      x: 100, y: 450, yDistance: -span, speed: Math.round(span / 5),
      gestureSourceType: 'mouse', preventFling: true,
    });
    const elapsedMs = Math.round(performance.now() - starting);
    await page.waitForFunction(() => {
      const node = document.querySelector('#esperienza');
      const rect = node.getBoundingClientRect();
      const native = Math.min(1, -rect.top / (rect.height - node.querySelector('.pj-stage').offsetHeight));
      const pose = Number(getComputedStyle(node).getPropertyValue('--pj-progress'));
      return native > .975 && Math.abs(native - pose) < .003;
    }, null, { timeout: 5000 });
    const settledMs = Math.round(performance.now() - starting - elapsedMs);
    const frames = await page.evaluate(() => { window.polpoQAStopFrames(); return window.polpoQAFrames; });
    const maxObservedGap = Math.max(...frames.map(frame => Math.abs(frame.native - frame.progress)));
    report.views.wheel = { elapsedMs, settledMs, maxObservedGap, frames };
    // Le catture ad alta risoluzione avvengono dopo il gesto: la compressione PNG
    // non influenza la durata dello scroll né le misure di sincronizzazione.
    for (let i = 1; i <= 8; i++) {
      await jump(page, i / 8);
      await snapshot(page, 'wheel-' + String(i).padStart(2, '0'));
    }
  } finally { await session.detach(); }
}

async function cinematic(browser, mobile) {
  const label = mobile ? 'mobile' : 'desktop';
  const { context, page } = await view(browser, label, { mobile });
  try {
    await page.waitForSelector('[data-world-state=ready]', { timeout: 30000 });
    await consent(page, !mobile);
    await overflow(page);
    await jump(page, 0);
    await page.keyboard.press('PageDown');
    await page.waitForFunction(() => window.scrollY > 50);
    await page.waitForTimeout(600);
    const frames = [];
    for (const progress of positions) {
      const chapter = await jump(page, progress);
      await snapshot(page, `${label}-${Math.round(progress * 100)}`);
      frames.push({ progress, chapter, draws: await drawCount(page) });
    }
    assert.equal(new Set(frames.map(frame => frame.chapter)).size, 4);
    assert.ok(frames.at(-1).draws > frames[0].draws);
    assert.equal(await jump(page, 0), frames[0].chapter);
    await snapshot(page, label + '-return');
    if (!mobile) {
      await wheelSequence(page);
      assert.equal(await jump(page, 0), frames[0].chapter);
      await jump(page, .6);
      await page.getByRole('button', { name: 'Riduci movimento' }).click();
      await page.locator('#esperienza[data-mode=reading]').waitFor();
      await reading(page);
      await performanceAtRest(page);
      await page.getByRole('button', { name: 'Attiva movimento' }).click();
      await page.locator('#esperienza[data-mode=cinematic]').waitFor({ timeout: 30000 });
      await jump(page, 0);
    }
    assert.equal(await page.evaluate(() => window.polpoQAMetrics.invalidMatrix), false);
    assert.equal(await page.evaluate(() => window.polpoQAMetrics.invalidBuffer), false);
    await performanceAtRest(page);
    await page.locator('#soluzioni').scrollIntoViewIfNeeded();
    await performanceAtRest(page);
    report.views[label] = frames;

    const summary = page.locator('#soluzioni details > summary').first();
    await summary.focus();
    const initial = await summary.evaluate(node => node.parentElement.open);
    await summary.press('Enter');
    assert.equal(await summary.evaluate(node => node.parentElement.open), !initial);
    await summary.press('Space');
    assert.equal(await summary.evaluate(node => node.parentElement.open), initial);
    const sectors = page.locator('#settori');
    const destinations = await sectors.locator('a[href^="/"]').evaluateAll(anchors => [...new Set(anchors.map(a => a.pathname))]);
    assert.ok(destinations.length >= 5);
    if (!mobile) {
      for (const pathname of [...new Set([...destinations, '/soluzioni', '/settori', '/metodo', '/contatti', '/cookie', '/privacy'])]) {
        const response = await context.request.get(new URL(pathname, base).href);
        assert.equal(response.status(), 200, pathname);
        report.routes[pathname] = response.status();
      }
      const target = page.locator('.pj-chapter a[href^="#soluzioni"], a[href="#soluzioni"]').first();
      await target.focus();
      await target.press('Enter');
      await page.waitForFunction(() => location.hash === '#soluzioni');
      await jump(page, 0);
      const contact = page.locator('main a[href="/contatti"]').first();
      const before = await page.evaluate(() => [performance.timeOrigin, window.polpoQAMetrics.releasedBuffers]);
      await contact.click();
      await page.waitForURL('**/contatti');
      assert.equal(await page.locator('[data-world-state]').count(), 0);
      if (await page.evaluate(() => performance.timeOrigin) === before[0]) {
        await page.waitForFunction(count => window.polpoQAMetrics.releasedBuffers > count, before[1]);
      }
      await page.goBack();
      await page.locator('#esperienza').waitFor({ state: 'attached' });
      await page.locator('#esperienza h1').scrollIntoViewIfNeeded();
      await page.waitForSelector('[data-world-state=ready]', { timeout: 15000 }).catch(async error => {
        const state = await page.evaluate(() => ({ url: location.href, scroll: scrollY, mode: document.querySelector('#esperienza')?.dataset.mode, scene: document.querySelector('[data-world-state]')?.dataset.worldState }));
        throw new Error(`Ritorno alla home: ${JSON.stringify(state)}. ${error.message}`);
      });
    }
  } finally { await context.close(); }
}

async function cssCinematic(browser, mobile) {
  const label = mobile ? 'css-mobile' : 'css-desktop';
  const { context, page } = await view(browser, label, { mobile, noWebGL: true });
  try {
    const world = page.locator('[data-world-engine=css][data-world-state=ready]');
    const camera = world.locator('[data-css-camera]');
    const print = world.locator('[data-css-piece=print]').first();
    await world.waitFor();
    await consent(page, false);
    await overflow(page);
    const frames = [];
    for (const progress of [0, .4, .6, 1, 0]) {
      const chapter = await jump(page, progress);
      if (progress === 0) {
        await page.waitForFunction(() => Number(getComputedStyle(document.querySelector('#esperienza')).getPropertyValue('--pj-progress')) === 0);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      }
      const matrix = await camera.evaluate(el => [...new DOMMatrixReadOnly(getComputedStyle(el).transform).toFloat64Array()]);
      const piece = await print.evaluate(el => [...new DOMMatrixReadOnly(getComputedStyle(el).transform).toFloat64Array()]);
      assert.equal(matrix.length, 16);
      assert.ok(matrix.every(Number.isFinite) && piece.every(Number.isFinite));
      const rect = await world.boundingBox();
      const viewport = page.viewportSize();
      assert.ok(Math.abs(rect.width - viewport.width) <= 1 && Math.abs(rect.height - viewport.height) <= 1);
      if (frames.length) assert.notDeepEqual(matrix, frames.at(-1).matrix);
      frames.push({ progress, chapter, matrix, piece });
      if (frames.length <= 4) await snapshot(page, label + '-' + Math.round(progress * 100));
    }
    assert.deepEqual(frames[0].matrix, frames.at(-1).matrix, 'Lo scroll inverso deve ripristinare la camera CSS iniziale');
    assert.notDeepEqual(frames[0].piece, frames[3].piece, 'La composizione iniziale deve riordinarsi');
    assert.deepEqual(frames[0].piece, frames.at(-1).piece, 'I fogli devono ritornare nella posizione iniziale');
    assert.equal(new Set(frames.map(frame => frame.chapter)).size, 4);
    assert.equal(await drawCount(page), 0);
    if (mobile) {
      await page.getByRole('button', { name: 'Riduci movimento' }).tap();
      await page.locator('#esperienza[data-mode=reading]').waitFor();
      await reading(page);
      await camera.waitFor({ state: 'detached' });
      await page.getByRole('button', { name: 'Attiva movimento' }).tap();
      await world.waitFor();
      await page.getByRole('link', { name: 'Salta l’esperienza' }).tap();
      await page.waitForFunction(() => location.hash === '#soluzioni' && document.activeElement?.id === 'soluzioni');
    }
    assert.equal(await drawCount(page), 0);
    report.views[label] = frames;
  } finally { await context.close(); }
}

async function fallback(browser, label, options) {
  const { context, page } = await view(browser, label, { mobile: true, ...options });
  try {
    if (!options.noJS) await consent(page, false);
    if (options.reduced) {
      await page.waitForFunction(() => document.querySelector('#esperienza')?.dataset.mode === 'reading');
    }
    await reading(page);
    if (!options.noJS) assert.equal(await drawCount(page), 0);
    assert.ok((await page.locator('main a[href="/contatti"]').all()).length > 0);
    await snapshot(page, label);
    report.views[label] = await page.locator('#esperienza .pj-chapter :is(h1,h2)').allInnerTexts();
  } finally { await context.close(); }
}

(async () => {
  output = process.env.POLPO_QA_OUTPUT || await fs.mkdtemp(path.join(os.tmpdir(), 'polpo-scroll-qa-'));
  await fs.mkdir(output, {recursive: true});
  console.log('Prove in', output);
  const browser = await chromium.launch({
    executablePath: process.env.POLPO_QA_CHROMIUM || undefined,
    args: ['--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
  });
  try {
    const cases = [
      ['mobile', () => cinematic(browser, true)],
      ['motion-reduce', () => fallback(browser, 'motion-reduce', { reduced: true })],
      ['css-desktop', () => cssCinematic(browser, false)],
      ['css-mobile', () => cssCinematic(browser, true)],
      ['no-js', () => fallback(browser, 'no-js', { noJS: true })],
      ['desktop', () => cinematic(browser, false)],
    ];
    for (const [name, run] of cases) {
      try { await run(); }
      catch (error) {
        console.error(name, error.message);
        report.errors.push({ label: name, error: error.message });
      }
    }
    const frames = report.views.wheel?.frames || [];
    assert.equal(frames.length, 8);
    for (const [index, frame] of frames.entries()) {
      if (index) {
        assert.ok(frame.draws > frames[index - 1].draws, 'Il 3D deve avanzare durante il gesto');
        assert.ok(frame.progress >= frames[index - 1].progress, 'La scena non deve invertire il moto');
      }
    }
    assert.deepEqual(report.blockedRequests, []);
    assert.deepEqual(report.errors, []);
    console.log('Controlli completati');
  } catch (error) {
    report.failure = String(error);
    throw error;
  } finally {
    await browser.close();
    await fs.writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
