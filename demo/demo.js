import '../src/index.js';
import { createOfflineSamples } from './samples.js';

const viewer = document.getElementById('viewer');
const themeBtn = document.getElementById('theme-toggle');
const themeLabel = document.getElementById('theme-label');
const themeIcon = document.getElementById('theme-icon');
const sceneGroup = document.getElementById('scene-buttons');
const statusFocus = document.getElementById('status-focus');
const statusRenderer = document.getElementById('status-renderer');

const apertureInput = document.getElementById('aperture-input');
const apertureOut = document.getElementById('aperture-out');
const boostInput = document.getElementById('boost-input');
const boostOut = document.getElementById('boost-out');
const modeBokehBtn = document.getElementById('mode-bokeh');
const splitBtn = document.getElementById('toggle-split');
const fallbackBtn = document.getElementById('toggle-fallback');
const splitPosGroup = document.getElementById('split-pos-group');
const splitPosInput = document.getElementById('split-pos-input');
const splitPosOut = document.getElementById('split-pos-out');
const colorInput = document.getElementById('upload-color');
const depthInput = document.getElementById('upload-depth');
const exportBtn = document.getElementById('export-btn');
const resetFocusBtn = document.getElementById('reset-focus-btn');
const snippetPre = document.getElementById('snippet');
const copyBtn = document.getElementById('copy-snippet');
const exportNote = document.getElementById('export-note');

const SUN_SVG = '<circle cx="12" cy="12" r="4"></circle><line x1="12" y1="2" x2="12" y2="5"></line><line x1="12" y1="19" x2="12" y2="22"></line><line x1="4.9" y1="4.9" x2="7.1" y2="7.1"></line><line x1="16.9" y1="16.9" x2="19.1" y2="19.1"></line><line x1="2" y1="12" x2="5" y2="12"></line><line x1="19" y1="12" x2="22" y2="12"></line><line x1="4.9" y1="19.1" x2="7.1" y2="16.9"></line><line x1="16.9" y1="7.1" x2="19.1" y2="4.9"></line>';
const MOON_SVG = '<path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79z"></path>';

const schemeMql = window.matchMedia('(prefers-color-scheme: light)');
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  themeLabel.textContent = theme === 'light' ? 'Light' : 'Dark';
  themeIcon.innerHTML = theme === 'light' ? SUN_SVG : MOON_SVG;
}
applyTheme(schemeMql.matches ? 'light' : 'dark');
schemeMql.addEventListener('change', (ev) => applyTheme(ev.matches ? 'light' : 'dark'));
themeBtn.addEventListener('click', () => {
  applyTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
});

const samples = createOfflineSamples();
let activeSample = samples[0];
let customColorUrl = '';
let customDepthUrl = '';
let usingFallback = false;

function formatFstop(val) {
  return `f/${Number(val).toFixed(1).replace(/\.0$/, '')}`;
}

function planeLabel(depth) {
  if (depth >= 0.80) return 'Near';
  if (depth >= 0.42) return 'Subject';
  return 'Far';
}

function setExportNote(msg) {
  exportNote.textContent = msg;
  exportNote.hidden = !msg;
}

function syncFillTrack(input) {
  const min = Number(input.min || 0);
  const max = Number(input.max || 100);
  const val = Number(input.value);
  const pct = max > min ? Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100)) : 0;
  input.style.setProperty('--fill-pct', `${pct.toFixed(1)}%`);
}

function renderSnippet(attrs) {
  snippetPre.textContent = '';
  const open = document.createElement('span');
  open.className = 'tok-tag';
  open.textContent = '<optical-lens-blur';
  snippetPre.append(open);
  for (const [k, v] of attrs) {
    snippetPre.append('\n  ');
    const attr = document.createElement('span');
    attr.className = 'tok-attr';
    attr.textContent = v === null ? k : `${k}="${v}"`;
    snippetPre.append(attr);
  }
  const close = document.createElement('span');
  close.className = 'tok-tag';
  close.textContent = '\n></optical-lens-blur>';
  snippetPre.append(close);
}

function syncReadout() {
  const st = viewer.getState();
  const fText = formatFstop(st.aperture);
  const boostPct = Math.round(st.highlightBoost * 100);
  const splitPct = Math.round(st.splitPos * 100);

  apertureInput.value = st.aperture.toFixed(1);
  boostInput.value = String(boostPct);
  splitPosInput.value = String(splitPct);
  syncFillTrack(boostInput);
  syncFillTrack(splitPosInput);

  apertureOut.value = fText;
  boostOut.value = `${boostPct}%`;
  splitPosOut.value = `${splitPct}%`;

  const modeIsAnalytic = usingFallback || st.depthMode === 'analytic-fallback';
  modeBokehBtn.setAttribute('aria-pressed', String(!st.split && !modeIsAnalytic));
  splitBtn.setAttribute('aria-pressed', String(st.split));
  fallbackBtn.setAttribute('aria-pressed', String(modeIsAnalytic));
  splitPosGroup.hidden = !st.split;

  statusFocus.textContent = `Focus: ${planeLabel(st.focusDepth)} · ${fText}`;
  const eng = st.renderer === 'webgl' ? 'WebGL' : 'Canvas 2D';
  const depthTag = st.depthMode === 'depth-map' ? 'Depth' : 'Analytic';
  statusRenderer.textContent = `${eng} · ${depthTag}`;

  const attrs = [
    ['src', './photo.jpg'],
    ...(!usingFallback && (customDepthUrl || !customColorUrl) ? [['depth-src', './depth.png']] : []),
    ['focus-x', st.focusX.toFixed(2)],
    ['focus-y', st.focusY.toFixed(2)],
    ['aperture', st.aperture.toFixed(1)],
    ['highlight-boost', st.highlightBoost.toFixed(2)],
    ...(st.split ? [['split', null], ['split-pos', st.splitPos.toFixed(2)]] : []),
    ['aspect', viewer.aspect],
  ];
  renderSnippet(attrs);
}

function selectSample(sample) {
  activeSample = sample;
  usingFallback = false;
  if (customColorUrl) {
    URL.revokeObjectURL(customColorUrl);
    customColorUrl = '';
  }
  if (customDepthUrl) {
    URL.revokeObjectURL(customDepthUrl);
    customDepthUrl = '';
  }
  viewer.setAttribute('aspect', sample.aspect);
  viewer.setAttribute('focus-x', sample.focusX.toFixed(2));
  viewer.setAttribute('focus-y', sample.focusY.toFixed(2));
  viewer.removeAttribute('focus-depth');
  viewer.setAttribute('aperture', sample.aperture.toFixed(1));
  viewer.setAttribute('highlight-boost', sample.highlightBoost.toFixed(2));
  viewer.setAttribute('depth-src', sample.depthSrc);
  viewer.setAttribute('src', sample.src);

  for (const btn of sceneGroup.querySelectorAll('button')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.sample === sample.id));
  }
  setExportNote('');
  syncReadout();
}

for (const sample of samples) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.dataset.sample = sample.id;
  btn.textContent = sample.label;
  btn.addEventListener('click', () => selectSample(sample));
  sceneGroup.append(btn);
}

apertureInput.addEventListener('input', () => {
  viewer.aperture = Number(apertureInput.value);
  syncReadout();
});

boostInput.addEventListener('input', () => {
  viewer.highlightBoost = Number(boostInput.value) / 100;
  syncReadout();
});

modeBokehBtn.addEventListener('click', () => {
  viewer.split = false;
  if (usingFallback) {
    usingFallback = false;
    const targetDepth = customDepthUrl || (!customColorUrl ? activeSample.depthSrc : '');
    if (targetDepth) viewer.setAttribute('depth-src', targetDepth);
  }
  syncReadout();
});

splitBtn.addEventListener('click', () => {
  viewer.split = !viewer.split;
  syncReadout();
});

splitPosInput.addEventListener('input', () => {
  viewer.splitPos = Number(splitPosInput.value) / 100;
  syncReadout();
});

fallbackBtn.addEventListener('click', () => {
  usingFallback = !usingFallback;
  if (usingFallback) {
    viewer.removeAttribute('depth-src');
    viewer.clearDepthData();
  } else {
    const targetDepth = customDepthUrl || (!customColorUrl ? activeSample.depthSrc : '');
    if (targetDepth) viewer.setAttribute('depth-src', targetDepth);
  }
  syncReadout();
});

resetFocusBtn.addEventListener('click', () => {
  viewer.setFocusPoint(activeSample.focusX, activeSample.focusY);
  syncReadout();
});

colorInput.addEventListener('change', () => {
  const file = colorInput.files?.[0];
  if (!file) return;
  if (customColorUrl) URL.revokeObjectURL(customColorUrl);
  customColorUrl = URL.createObjectURL(file);
  if (!customDepthUrl) {
    usingFallback = true;
    viewer.removeAttribute('depth-src');
    viewer.clearDepthData();
  }
  viewer.setAttribute('aspect', 'auto');
  viewer.setAttribute('src', customColorUrl);
  for (const btn of sceneGroup.querySelectorAll('button')) {
    btn.setAttribute('aria-pressed', 'false');
  }
  setExportNote('');
  syncReadout();
  colorInput.value = '';
});

depthInput.addEventListener('change', () => {
  const file = depthInput.files?.[0];
  if (!file) return;
  if (customDepthUrl) URL.revokeObjectURL(customDepthUrl);
  customDepthUrl = URL.createObjectURL(file);
  usingFallback = false;
  viewer.setAttribute('depth-src', customDepthUrl);
  setExportNote('');
  syncReadout();
  depthInput.value = '';
});

exportBtn.addEventListener('click', async () => {
  exportBtn.disabled = true;
  setExportNote('Rendering full-resolution PNG…');
  try {
    const blob = await viewer.exportBlob('image/png');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `optical-lens-blur-${activeSample.id}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 15000);
    setExportNote(`Exported ${(blob.size / 1024).toFixed(1)} KB PNG locally.`);
  } catch (err) {
    setExportNote(err instanceof Error ? err.message : 'Export failed.');
  } finally {
    exportBtn.disabled = false;
  }
});

copyBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(snippetPre.textContent || '');
    copyBtn.textContent = 'Copied';
    setTimeout(() => {
      copyBtn.textContent = 'Copy';
    }, 1400);
  } catch {
    copyBtn.textContent = 'Select';
  }
});

const attrObserver = new MutationObserver(() => syncReadout());
attrObserver.observe(viewer, {
  attributes: true,
  attributeFilter: ['aperture', 'highlight-boost', 'split', 'split-pos', 'focus-x', 'focus-y', 'focus-depth'],
});

viewer.addEventListener('lens-blur-ready', () => syncReadout());
viewer.addEventListener('focuschange', () => syncReadout());
viewer.addEventListener('lens-blur-context-lost', () => syncReadout());
viewer.addEventListener('lens-blur-context-restored', () => syncReadout());

selectSample(samples[0]);
