import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startDemoServer } from '../scripts/serve-demo.mjs';

const STEP_TIMEOUT_MS = 15_000;
const TOTAL_TIMEOUT_MS = 60_000;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CAPTURE_DIR = process.env.CAPTURE_SCREENSHOTS_DIR
  ? path.resolve(process.env.CAPTURE_SCREENSHOTS_DIR)
  : '';

async function loadPlaywright() {
  if (process.env.PLAYWRIGHT_MODULE) {
    return import(process.env.PLAYWRIGHT_MODULE);
  }
  try {
    return await import('playwright');
  } catch {
    const searchBases = [path.resolve(ROOT, '..'), path.resolve(ROOT, '..', '..')];
    for (const base of searchBases) {
      let entries = [];
      try {
        entries = fs.readdirSync(base, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const candidate = path.join(base, entry.name, 'node_modules', 'playwright', 'index.mjs');
        if (fs.existsSync(candidate)) {
          return import(pathToFileURL(candidate).href);
        }
      }
    }
    throw new Error('Playwright not found. Install playwright or set PLAYWRIGHT_MODULE.');
  }
}

const { chromium } = await loadPlaywright();
const { server, port } = await startDemoServer(0);
const origin = `http://127.0.0.1:${port}`;
const baseUrl = `${origin}/demo/`;

if (CAPTURE_DIR) fs.mkdirSync(CAPTURE_DIR, { recursive: true });

let browser = null;
let watchdog = null;

async function measurePatches(page) {
  return page.evaluate(() => {
    const el = document.querySelector('#viewer');
    const sr = el.shadowRoot;
    const canvas = sr.querySelector('canvas:not([hidden])');
    const probe = document.createElement('canvas');
    probe.width = 320;
    probe.height = 400;
    const ctx = probe.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(canvas, 0, 0, probe.width, probe.height);
    const data = ctx.getImageData(0, 0, probe.width, probe.height).data;

    const patchStats = (u0, v0, u1, v1) => {
      const x0 = Math.max(1, Math.floor(u0 * probe.width));
      const y0 = Math.max(1, Math.floor(v0 * probe.height));
      const x1 = Math.min(probe.width - 2, Math.floor(u1 * probe.width));
      const y1 = Math.min(probe.height - 2, Math.floor(v1 * probe.height));
      let gradSum = 0;
      let lumaSum = 0;
      let count = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * probe.width + x) * 4;
          const lum = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
          const iR = (y * probe.width + x + 1) * 4;
          const iD = ((y + 1) * probe.width + x) * 4;
          const lumR = 0.2126 * data[iR] + 0.7152 * data[iR + 1] + 0.0722 * data[iR + 2];
          const lumD = 0.2126 * data[iD] + 0.7152 * data[iD + 1] + 0.0722 * data[iD + 2];
          gradSum += Math.abs(lum - lumR) + Math.abs(lum - lumD);
          lumaSum += lum;
          count++;
        }
      }
      return {
        meanGrad: gradSum / Math.max(1, count),
        meanLuma: lumaSum / Math.max(1, count),
        normSharp: (gradSum / Math.max(1, count)) / Math.max(10, lumaSum / Math.max(1, count)),
      };
    };

    return {
      subject: patchStats(0.28, 0.45, 0.72, 0.69),
      bgWindows: patchStats(0.04, 0.26, 0.20, 0.42),
      bgLamp: patchStats(0.04, 0.11, 0.24, 0.24),
      leftSplit: patchStats(0.04, 0.26, 0.20, 0.42),
      rightSplit: patchStats(0.84, 0.24, 0.98, 0.42),
    };
  });
}

async function runLayoutAndA11yChecks(page, label, isDesktop) {
  const result = await page.evaluate(() => {
    const parseRgb = (str) => {
      const m = String(str || '').match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
      if (!m) return null;
      return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
    };
    const relLum = ([r, g, b]) => {
      const ch = [r, g, b].map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
    };
    const contrast = (fg, bg) => {
      const l1 = relLum(fg);
      const l2 = relLum(bg);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const resolveBg = (el) => {
      let cur = el;
      while (cur) {
        const rgba = parseRgb(getComputedStyle(cur).backgroundColor);
        if (rgba && rgba[3] >= 0.95) return rgba;
        cur = cur.parentElement;
      }
      return parseRgb(getComputedStyle(document.body).backgroundColor) || [12, 14, 19, 1];
    };

    const overflow = document.documentElement.scrollWidth - window.innerWidth;
    const header = document.querySelector('header.topbar');
    const hStyle = header ? getComputedStyle(header) : null;
    const hBg = hStyle ? parseRgb(hStyle.backgroundColor) : null;
    const hRect = header?.getBoundingClientRect();
    const viewerRect = document.querySelector('#viewer')?.getBoundingClientRect();

    const smallButtons = [];
    for (const el of document.querySelectorAll('button, label.file-btn, footer a')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.height < 43.5) smallButtons.push(`${el.textContent?.trim()}:${Math.round(r.height)}px`);
    }

    const lowContrast = [];
    for (const el of document.querySelectorAll('h1, .lead, button, .status-strip span, .label-row label, .label-row output, footer a')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const fg = parseRgb(getComputedStyle(el).color);
      const bg = resolveBg(el);
      if (fg && bg) {
        const ratio = contrast(fg, bg);
        if (ratio < 4.45) lowContrast.push(`${el.textContent?.trim()}:${ratio.toFixed(2)}`);
      }
    }

    const footerRect = document.querySelector('footer.site-footer')?.getBoundingClientRect();
    const boostInput = document.querySelector('#boost-input');
    const boostOutVal = document.querySelector('#boost-out')?.textContent?.trim();
    const splitModeEl = document.querySelector('#viewer');
    const sliderSyncOk =
      boostInput && boostOutVal === `${boostInput.value}%` &&
      Math.round((splitModeEl?.highlightBoost ?? 0) * 100) === Number(boostInput.value);

    return {
      overflow,
      headerSticky: Boolean(hStyle && hStyle.position === 'sticky'),
      headerOpaque: Boolean(hBg && hBg[3] >= 0.95),
      headerHeight: hRect ? hRect.height : 0,
      viewerTop: viewerRect ? viewerRect.top : 9999,
      viewerBottom: viewerRect ? viewerRect.bottom : 9999,
      footerBottom: footerRect ? footerRect.bottom : 9999,
      viewportHeight: window.innerHeight,
      bannedTags: document.querySelectorAll('select, details').length,
      smallButtons,
      lowContrast,
      sliderSyncOk,
    };
  });

  assert.equal(result.overflow, 0, `${label}: overflowX=${result.overflow}`);
  assert.equal(result.headerSticky, true, `${label}: header must be sticky`);
  assert.equal(result.headerOpaque, true, `${label}: header must be opaque`);
  assert.ok(result.headerHeight <= 60, `${label}: single-row header height <= 60px, got ${result.headerHeight}`);
  assert.ok(result.viewerTop < result.viewportHeight * 0.65, `${label}: interactive stage must be visible above the fold`);
  if (isDesktop) {
    assert.ok(result.footerBottom <= result.viewportHeight + 1, `${label}: footer must fit above 900px fold, got ${result.footerBottom}`);
  }
  assert.equal(result.sliderSyncOk, true, `${label}: Highlight Boost slider thumb must match readout`);
  assert.equal(result.bannedTags, 0, `${label}: zero <select>/<details> allowed`);
  assert.deepEqual(result.smallButtons, [], `${label}: undersized targets=${result.smallButtons.join(',')}`);
  assert.deepEqual(result.lowContrast, [], `${label}: lowContrast=${result.lowContrast.join(',')}`);
}

async function verifyViewportAndTheme(viewport, colorScheme, extended) {
  const context = await browser.newContext({ viewport, colorScheme });
  const page = await context.newPage();
  page.setDefaultTimeout(STEP_TIMEOUT_MS);

  const consoleErrors = [];
  const externalRequests = [];
  const httpFailures = [];

  page.on('pageerror', (err) => consoleErrors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('response', (res) => {
    if (res.status() >= 400) httpFailures.push(`${res.status()} ${res.url()}`);
  });
  await page.route('**/*', (route) => {
    const reqUrl = route.request().url();
    if (reqUrl.startsWith(origin) || reqUrl.startsWith('data:') || reqUrl.startsWith('blob:')) {
      return route.continue();
    }
    externalRequests.push(reqUrl);
    return route.abort();
  });

  await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: STEP_TIMEOUT_MS });
  await page.waitForFunction(
    () => {
      const el = document.querySelector('#viewer');
      const st = el?.getState?.();
      return Boolean(st && st.hasImage && st.hasDepthMap && st.renderer === 'webgl');
    },
    null,
    { timeout: STEP_TIMEOUT_MS },
  );

  const label = `${viewport.width}x${viewport.height}-${colorScheme}`;
  assert.equal(await page.locator('html').getAttribute('data-theme'), colorScheme);
  await runLayoutAndA11yChecks(page, label, viewport.width >= 1024);

  if (CAPTURE_DIR) {
    await page.screenshot({ path: path.join(CAPTURE_DIR, `${label}.png`), fullPage: false });
  }

  // Test theme toggle flips cleanly and restores
  await page.click('#theme-toggle');
  assert.notEqual(await page.locator('html').getAttribute('data-theme'), colorScheme);
  await page.click('#theme-toggle');
  assert.equal(await page.locator('html').getAttribute('data-theme'), colorScheme);

  // Measure midground subject sharpness vs blurred background windows
  const subjectFocused = await measurePatches(page);
  assert.ok(
    subjectFocused.subject.meanGrad > 8,
    `${label}: focused subject must render crisp facial/glasses edges (subj=${subjectFocused.subject.meanGrad.toFixed(2)})`,
  );

  // Pointer drag refocus with synchronous getBoundingClientRect reflow spy during pointermove
  const box = await page.locator('#viewer').boundingBox();
  assert.ok(box && box.width > 120 && box.height > 120);
  const dragReport = await page.evaluate(
    async ({ bx, by, bw, bh }) => {
      const el = document.querySelector('#viewer');
      const stage = el.shadowRoot.querySelector('.stage');
      const events = [];
      const onFocus = (ev) => events.push(ev.detail);
      el.addEventListener('focuschange', onFocus);

      const origRect = Element.prototype.getBoundingClientRect;
      let moveRectCalls = 0;
      const fire = (type, x, y, extra = {}) =>
        stage.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            composed: true,
            pointerId: 1,
            isPrimary: true,
            pointerType: 'touch',
            button: 0,
            clientX: x,
            clientY: y,
            ...extra,
          }),
        );

      fire('pointerdown', bx + bw * 0.50, by + bh * 0.58);
      Element.prototype.getBoundingClientRect = function patchedRect() {
        moveRectCalls++;
        return origRect.call(this);
      };
      try {
        for (let i = 1; i <= 6; i++) {
          const t = i / 6;
          fire('pointermove', bx + bw * (0.50 - t * 0.36), by + bh * (0.58 - t * 0.24));
        }
      } finally {
        Element.prototype.getBoundingClientRect = origRect;
      }
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      fire('pointerup', bx + bw * 0.14, by + bh * 0.34);
      el.removeEventListener('focuschange', onFocus);

      return {
        moveRectCalls,
        eventCount: events.length,
        lastEvent: events.at(-1) || null,
        state: el.getState(),
      };
    },
    { bx: box.x, by: box.y, bw: box.width, bh: box.height },
  );

  assert.equal(dragReport.moveRectCalls, 0, `${label}: pointermove must trigger 0 getBoundingClientRect() reflows`);
  assert.ok(dragReport.eventCount >= 2, `${label}: drag must emit focuschange events`);
  assert.ok(dragReport.lastEvent.focusDepth < 0.35, `${label}: refocused background depth must drop <0.35, got ${dragReport.lastEvent.focusDepth}`);

  const bgFocused = await measurePatches(page);
  assert.ok(
    bgFocused.bgWindows.normSharp > subjectFocused.bgWindows.normSharp * 1.4,
    `${label}: background windows must sharpen after refocus (normSharp ${subjectFocused.bgWindows.normSharp.toFixed(3)} -> ${bgFocused.bgWindows.normSharp.toFixed(3)})`,
  );
  assert.ok(
    bgFocused.subject.meanGrad < subjectFocused.subject.meanGrad * 0.75,
    `${label}: midground subject must soften when refocused to far plane (${subjectFocused.subject.meanGrad.toFixed(2)} -> ${bgFocused.subject.meanGrad.toFixed(2)})`,
  );

  if (CAPTURE_DIR && extended) {
    await page.screenshot({ path: path.join(CAPTURE_DIR, '1440x900-refocused-bg.png'), fullPage: false });
  }

  if (extended) {
    // Restore subject focus & verify highlight-boost increases defocused bokeh disc brightness
    await page.click('#reset-focus-btn');
    await page.evaluate(() => {
      const el = document.querySelector('#viewer');
      el.highlightBoost = 0;
    });
    await page.waitForTimeout(60);
    const lowBoost = await measurePatches(page);
    await page.evaluate(() => {
      const el = document.querySelector('#viewer');
      el.highlightBoost = 1.5;
    });
    await page.waitForTimeout(60);
    const highBoost = await measurePatches(page);
    assert.ok(
      highBoost.bgLamp.meanLuma > lowBoost.bgLamp.meanLuma + 2,
      `highlight-boost must lift defocused point-light bokeh (${lowBoost.bgLamp.meanLuma.toFixed(2)} -> ${highBoost.bgLamp.meanLuma.toFixed(2)})`,
    );
    const boostSynced = await page.evaluate(() => ({
      inputVal: document.querySelector('#boost-input').value,
      fillPct: document.querySelector('#boost-input').style.getPropertyValue('--fill-pct'),
      outText: document.querySelector('#boost-out').textContent,
    }));
    assert.equal(boostSynced.inputVal, '150');
    assert.equal(boostSynced.fillPct, '100.0%');
    assert.equal(boostSynced.outText, '150%');

    // Split compare mode shows crisp original left vs blurred right
    await page.click('#toggle-split');
    await page.waitForFunction(() => document.querySelector('#viewer').split === true);
    await page.waitForTimeout(60);
    const splitStats = await measurePatches(page);
    assert.ok(
      splitStats.leftSplit.normSharp > splitStats.rightSplit.normSharp * 1.4,
      `split left original must stay crisp vs blurred right bokeh (left=${splitStats.leftSplit.normSharp.toFixed(3)}, right=${splitStats.rightSplit.normSharp.toFixed(3)})`,
    );
    if (CAPTURE_DIR) {
      await page.screenshot({ path: path.join(CAPTURE_DIR, '1440x900-split-compare.png'), fullPage: false });
    }
    await page.evaluate(() => {
      const el = document.querySelector('#viewer');
      el.splitPos = 0.3;
    });
    assert.equal((await page.evaluate(() => document.querySelector('#viewer').splitPos)), 0.3);

    // Export clean unsplit PNG blob and confirm preview restores
    const exportCheck = await page.evaluate(async () => {
      const el = document.querySelector('#viewer');
      const blob = await el.exportBlob('image/png');
      const head = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
      return {
        type: blob.type,
        size: blob.size,
        sig: [...head],
        afterSplit: el.split,
      };
    });
    assert.equal(exportCheck.type, 'image/png');
    assert.ok(exportCheck.size > 5000, `Expected PNG blob >5KB, got ${exportCheck.size}`);
    assert.deepEqual(exportCheck.sig, [137, 80, 78, 71, 13, 10, 26, 10]);
    assert.equal(exportCheck.afterSplit, true);

    // interactive=false unlocks touch-action: auto and ignores refocus clicks
    const lockCheck = await page.evaluate(() => {
      const el = document.querySelector('#viewer');
      el.interactive = false;
      const canvas = el.shadowRoot.querySelector('canvas:not([hidden])');
      const touchAction = getComputedStyle(canvas).touchAction;
      const beforeX = el.focusX;
      const stage = el.shadowRoot.querySelector('.stage');
      stage.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 2, isPrimary: true, button: 0, clientX: 20, clientY: 20 }));
      const afterX = el.focusX;
      el.interactive = true;
      return { touchAction, beforeX, afterX };
    });
    assert.equal(lockCheck.touchAction, 'auto');
    assert.equal(lockCheck.afterX, lockCheck.beforeX);

    // max-radius & dof-slab & focus-depth attributes reactively update state
    const attrCheck = await page.evaluate(() => {
      const el = document.querySelector('#viewer');
      el.setAttribute('max-radius', '24');
      el.setAttribute('dof-slab', '0.09');
      el.setAttribute('focus-depth', '0.25');
      const st = el.getState();
      el.removeAttribute('max-radius');
      el.removeAttribute('dof-slab');
      el.removeAttribute('focus-depth');
      return st;
    });
    assert.equal(attrCheck.maxRadiusPx, 24);
    assert.equal(attrCheck.dofSlab, 0.09);
    assert.equal(attrCheck.focusDepth, 0.25);

    // Analytic depth fallback when depth-src is removed
    await page.click('#toggle-split');
    await page.click('#toggle-fallback');
    await page.waitForFunction(() => document.querySelector('#viewer').getState().depthMode === 'analytic-fallback');
    const fallbackDepthUrl = await page.evaluate(() => document.querySelector('#viewer').getDepthDataUrl());
    assert.ok(fallbackDepthUrl.startsWith('data:image/png;base64,'));

    // IntersectionObserver offscreen sleep & return
    await page.evaluate(() => {
      document.body.style.paddingTop = '3200px';
      window.scrollTo(0, 0);
    });
    await page.waitForFunction(() => document.querySelector('#viewer').getState().offscreenPaused === true);
    await page.evaluate(() => {
      document.body.style.paddingTop = '';
    });
    await page.waitForFunction(() => document.querySelector('#viewer').getState().offscreenPaused === false);

    // WebGL context loss degrades cleanly to Canvas 2D fallback, then restores
    const hasLoseExt = await page.evaluate(() => {
      const el = document.querySelector('#viewer');
      const glCanvas = el.shadowRoot.querySelector('canvas.main-canvas');
      const gl = glCanvas.getContext('webgl') || glCanvas.getContext('experimental-webgl');
      const ext = gl?.getExtension('WEBGL_lose_context');
      if (!ext) return false;
      window.__olbLoseExt = ext;
      ext.loseContext();
      return true;
    });
    if (hasLoseExt) {
      await page.waitForFunction(() => {
        const st = document.querySelector('#viewer').getState();
        return st.contextLost === true && st.renderer === '2d';
      });
      await page.evaluate(() => {
        window.__olbLoseExt.restoreContext();
        delete window.__olbLoseExt;
      });
      await page.waitForFunction(() => {
        const st = document.querySelector('#viewer').getState();
        return st.contextLost === false && st.renderer === 'webgl';
      });
    }

    // Regression checks: matching-attr focus setter, offscreen exportBlob FBO restore, and custom depth persistence
    const redTeamRegressions = await page.evaluate(async () => {
      const el = document.querySelector('#viewer');
      const glCanvas = el.shadowRoot.querySelector('canvas.main-canvas');

      // 1) focusX setter matching attribute still updates state after setFocusPoint
      el.setAttribute('focus-x', '0.5000');
      el.setFocusPoint(0.20, 0.25);
      el.focusX = 0.50;
      const focusAfterMatchAttr = el.focusX;

      // 2) setDepthData persists across async src decode when depth-src is omitted
      const probe = document.createElement('canvas');
      probe.width = 160;
      probe.height = 200;
      const pctx = probe.getContext('2d');
      pctx.fillStyle = '#446688';
      pctx.fillRect(0, 0, 160, 200);
      const customSrc = probe.toDataURL('image/png');
      const rawDepth = new Float32Array(32 * 40);
      rawDepth.fill(0.42);
      const tmp = document.createElement('optical-lens-blur');
      tmp.style.cssText = 'position:fixed;top:-2000px;width:160px;height:200px;';
      document.body.appendChild(tmp);
      const readyP = new Promise((r) => tmp.addEventListener('lens-blur-ready', (e) => r(e.detail), { once: true }));
      tmp.src = customSrc;
      tmp.setDepthData(rawDepth, 32, 40);
      const readyDetail = await readyP;
      tmp.remove();

      // 3) Offscreen exportBlob restores preview canvas dimensions in finally
      document.body.style.paddingTop = '3200px';
      window.scrollTo(0, 0);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const blob = await el.exportBlob('image/png');
      const restoredW = glCanvas.width;
      const restoredH = glCanvas.height;
      document.body.style.paddingTop = '';
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

      return { focusAfterMatchAttr, customDepthMode: readyDetail.depthMode, blobSize: blob.size, restoredW, restoredH, previewW: el.getState().previewWidth, previewH: el.getState().previewHeight };
    });
    assert.equal(redTeamRegressions.focusAfterMatchAttr, 0.5);
    assert.equal(redTeamRegressions.customDepthMode, 'depth-map');
    assert.ok(redTeamRegressions.blobSize > 1000);
    assert.equal(redTeamRegressions.restoredW, redTeamRegressions.previewW);
    assert.equal(redTeamRegressions.restoredH, redTeamRegressions.previewH);

    // Explicit renderer-2d layered Canvas 2D blur check
    const fallback2d = await page.evaluate(async () => {
      const el = document.querySelector('#viewer');
      el.setAttribute('renderer-2d', '');
      el.setFocusPoint(0.52, 0.37);
      const st = el.getState();
      el.removeAttribute('renderer-2d');
      return st;
    });
    assert.equal(fallback2d.renderer, '2d');

    // disconnectedCallback frees GPU state and reconnect cleanly restores WebGL
    const reattach = await page.evaluate(async () => {
      const el = document.querySelector('#viewer');
      const parent = el.parentElement;
      el.remove();
      const detachedState = el.getState();
      parent.append(el);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return { detachedState, attachedState: el.getState() };
    });
    assert.equal(reattach.detachedState.renderer, 'none');
    assert.equal(reattach.attachedState.renderer, 'webgl');

    // Standalone minified bundle mount check
    const distPage = await context.newPage();
    distPage.setDefaultTimeout(STEP_TIMEOUT_MS);
    distPage.on('pageerror', (err) => consoleErrors.push(String(err)));
    distPage.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    await distPage.route(`${origin}/__min__.html`, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: `<!doctype html><link rel="icon" href="data:,"><script type="module" src="/dist/optical-lens-blur.min.js"></script><optical-lens-blur id="m" style="width:240px;height:300px"></optical-lens-blur>`,
      }),
    );
    await distPage.goto(`${origin}/__min__.html`, { waitUntil: 'domcontentloaded', timeout: STEP_TIMEOUT_MS });
    await distPage.waitForFunction(() => Boolean(customElements.get('optical-lens-blur')));
    const minState = await distPage.evaluate(async () => {
      const c = document.createElement('canvas');
      c.width = 96;
      c.height = 120;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#335577';
      ctx.fillRect(0, 0, 96, 120);
      const el = document.querySelector('#m');
      const p = new Promise((r) => el.addEventListener('lens-blur-ready', () => r(el.getState()), { once: true }));
      el.src = c.toDataURL('image/png');
      return p;
    });
    assert.equal(minState.renderer, 'webgl');
    await distPage.close();
  }

  assert.deepEqual(consoleErrors, [], `${label}: console/page errors: ${consoleErrors.join('; ')}`);
  assert.deepEqual(httpFailures, [], `${label}: HTTP >=400: ${httpFailures.join('; ')}`);
  assert.deepEqual(externalRequests, [], `${label}: unexpected external requests: ${externalRequests.join(', ')}`);

  await context.close();
  console.log(`PASS ${label}`);
}

try {
  const launchOpts = {
    headless: true,
    timeout: STEP_TIMEOUT_MS,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  };
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH) {
    launchOpts.executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  } else if (process.env.PLAYWRIGHT_CHANNEL) {
    launchOpts.channel = process.env.PLAYWRIGHT_CHANNEL;
  } else if (!fs.existsSync(chromium.executablePath())) {
    launchOpts.channel = 'chrome';
  }
  browser = await chromium.launch(launchOpts);

  const deadline = new Promise((_, reject) => {
    watchdog = setTimeout(() => reject(new Error('Playwright suite exceeded 60s bound')), TOTAL_TIMEOUT_MS);
  });

  await Promise.race([
    (async () => {
      await verifyViewportAndTheme({ width: 1440, height: 900 }, 'dark', true);
      await verifyViewportAndTheme({ width: 1440, height: 900 }, 'light', false);
      await verifyViewportAndTheme({ width: 390, height: 844 }, 'dark', false);
      await verifyViewportAndTheme({ width: 390, height: 844 }, 'light', false);
    })(),
    deadline,
  ]);
} finally {
  clearTimeout(watchdog);
  if (browser) await browser.close();
  server.close();
}
