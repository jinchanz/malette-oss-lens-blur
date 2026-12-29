import '../src/index.js';
import { createOfflineSamples } from './samples.js';

const viewer = document.getElementById('viewer');
const themeBtn = document.getElementById('theme-toggle');
const sceneGroup = document.getElementById('scene-buttons');
const statusFocus = document.getElementById('status-focus');
const statusRenderer = document.getElementById('status-renderer');

const apertureInput = document.getElementById('aperture-input');
const apertureOut = document.getElementById('aperture-out');
const boostInput = document.getElementById('boost-input');
const boostOut = document.getElementById('boost-out');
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

const schemeMql = window.matchMedia('(prefers-color-scheme: light)');
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  themeBtn.textContent = theme === 'light' ? 'Light' : 'Dark';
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

function syncReadout() {
  const st = viewer.getState();
  const fText = formatFstop(st.aperture);
  apertureOut.value = fText;
  boostOut.value = `${Math.round(st.highlightBoost * 100)}%`;
  splitPosOut.value = `${Math.round(st.splitPos * 100)}%`;
  statusFocus.textContent = `Focus: ${planeLabel(st.focusDepth)} ${Math.round(st.focusDepth * 100)}% · ${fText}`;
  statusRenderer.textContent = st.renderer === 'webgl'
    ? `webgl1 · ${st.depthMode === 'depth-map' ? 'depth' : 'analytic'}`
    : `canvas2d · ${st.depthMode === 'depth-map' ? 'depth' : 'analytic'}`;

  const attrs = [
    `src="./photo.jpg"`,
    !usingFallback && (customDepthUrl || !customColorUrl) ? `depth-src="./depth.png"` : '',
    `focus-x="${st.focusX.toFixed(2)}"`,
    `focus-y="${st.focusY.toFixed(2)}"`,
    `aperture="${st.aperture.toFixed(1)}"`,
    `highlight-boost="${st.highlightBoost.toFixed(2)}"`,
    st.split ? `split split-pos="${st.splitPos.toFixed(2)}"` : '',
    `aspect="${viewer.aspect}"`,
  ].filter(Boolean);
  snippetPre.textContent = `<optical-lens-blur\n  ${attrs.join('\n  ')}\n></optical-lens-blur>`;
}

function selectSample(sample) {
  activeSample = sample;
  usingFallback = false;
  fallbackBtn.setAttribute('aria-pressed', 'false');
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
  apertureInput.value = sample.aperture.toFixed(1);
  boostInput.value = String(Math.round(sample.highlightBoost * 100));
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

splitBtn.addEventListener('click', () => {
  const next = !viewer.split;
  viewer.split = next;
  splitBtn.setAttribute('aria-pressed', String(next));
  splitPosGroup.hidden = !next;
  syncReadout();
});

splitPosInput.addEventListener('input', () => {
  viewer.splitPos = Number(splitPosInput.value) / 100;
  syncReadout();
});

fallbackBtn.addEventListener('click', () => {
  usingFallback = !usingFallback;
  fallbackBtn.setAttribute('aria-pressed', String(usingFallback));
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
    fallbackBtn.setAttribute('aria-pressed', 'true');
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
  fallbackBtn.setAttribute('aria-pressed', 'false');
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

viewer.addEventListener('lens-blur-ready', () => syncReadout());
viewer.addEventListener('focuschange', () => syncReadout());
viewer.addEventListener('lens-blur-context-lost', () => syncReadout());
viewer.addEventListener('lens-blur-context-restored', () => syncReadout());

selectSample(samples[0]);
