import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_DEPTH_H,
  DEFAULT_DEPTH_W,
  DEFAULT_OPTICS,
  GOLDEN_ANGLE_RAD,
  MAX_DEPTH_DIMENSION,
  MAX_EXPORT_DIMENSION,
  MAX_PREVIEW_DIMENSION,
  clamp,
  clamp01,
  clampDimensions,
  computeCircleOfConfusion,
  computeOpticalParams,
  createAnalyticPortraitDepth,
  dilateDepthField,
  downsampleDepthField,
  packDepthRgba,
  resolveAspectRatio,
  sampleDepthAt,
  smoothDepthField,
  smoothstep,
  vogelDiskSample,
} from '../src/math.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('clamp, clamp01, smoothstep, and resolveAspectRatio behave deterministically', () => {
  assert.equal(clamp(-2, 0, 10), 0);
  assert.equal(clamp(42, 0, 10), 10);
  assert.equal(clamp(Number.NaN, 3, 9), 3);
  assert.equal(clamp01(0.75), 0.75);
  assert.equal(clamp01(1.4), 1);
  assert.equal(clamp01(-0.2), 0);
  assert.equal(smoothstep(0, 1, -1), 0);
  assert.equal(smoothstep(0, 1, 0.5), 0.5);
  assert.equal(smoothstep(0, 1, 2), 1);
  assert.ok(Math.abs(resolveAspectRatio('4:5') - 0.8) < 1e-6);
  assert.ok(Math.abs(resolveAspectRatio('16:10') - 1.6) < 1e-6);
  assert.ok(Math.abs(resolveAspectRatio('auto', 1200, 800) - 1.5) < 1e-6);
  assert.ok(Math.abs(resolveAspectRatio('invalid', 1000, 1000) - 1.0) < 1e-6);
});

test('computeOpticalParams scales inversely with aperture and honors clamped overrides', () => {
  assert.equal(MAX_PREVIEW_DIMENSION, 1600);
  assert.equal(MAX_EXPORT_DIMENSION, 4096);
  assert.equal(MAX_DEPTH_DIMENSION, 512);

  const wide = computeOpticalParams({ aperture: 1.4, shortSidePx: 800 });
  const stopped = computeOpticalParams({ aperture: 11.0, shortSidePx: 800 });
  assert.ok(wide.maxRadiusPx > stopped.maxRadiusPx * 3, 'Wide aperture must yield much larger bokeh radius');
  assert.ok(stopped.dofSlab > wide.dofSlab, 'Stopped-down aperture must widen sharp DOF slab');

  const clampedLo = computeOpticalParams({ aperture: 0.4, shortSidePx: 800 });
  const clampedHi = computeOpticalParams({ aperture: 64, shortSidePx: 800 });
  assert.equal(clampedLo.aperture, 1.2);
  assert.equal(clampedHi.aperture, 16.0);

  const overridden = computeOpticalParams({ aperture: 4.0, shortSidePx: 800, maxRadius: 120, dofSlab: 0.001 });
  assert.equal(overridden.maxRadiusPx, 96);
  assert.equal(overridden.dofSlab, 0.005);

  const explicitZero = computeOpticalParams({ aperture: 2.0, shortSidePx: 800, maxRadius: 0 });
  assert.equal(explicitZero.maxRadiusPx, 0);
});

test('computeCircleOfConfusion is zero inside dofSlab and grows monotonically outside', () => {
  const inSlab = computeCircleOfConfusion({ depth: 0.65, focusDepth: 0.62, dofSlab: 0.05 });
  assert.equal(inSlab, 0);

  const nearMid = computeCircleOfConfusion({ depth: 0.80, focusDepth: 0.60, dofSlab: 0.05 });
  const nearMax = computeCircleOfConfusion({ depth: 0.98, focusDepth: 0.60, dofSlab: 0.05 });
  assert.ok(nearMid > 0 && nearMax > nearMid, 'Near-field CoC must grow away from focal slab');

  const farMid = computeCircleOfConfusion({ depth: 0.40, focusDepth: 0.60, dofSlab: 0.05 });
  const farMax = computeCircleOfConfusion({ depth: 0.05, focusDepth: 0.60, dofSlab: 0.05 });
  assert.ok(farMid > 0 && farMax > farMid, 'Far-field CoC must grow away from focal slab');

  const radialCenter = computeCircleOfConfusion({
    depth: 0.6,
    focusDepth: 0.6,
    dofSlab: 0.04,
    u: 0.5,
    v: 0.5,
    focusX: 0.5,
    focusY: 0.5,
    aspect: 0.8,
    radialAssist: true,
  });
  const radialCorner = computeCircleOfConfusion({
    depth: 0.6,
    focusDepth: 0.6,
    dofSlab: 0.04,
    u: 0.05,
    v: 0.05,
    focusX: 0.5,
    focusY: 0.5,
    aspect: 0.8,
    radialAssist: true,
  });
  assert.equal(radialCenter, 0);
  assert.ok(radialCorner > 0.25);
});

test('vogelDiskSample stays inside unit disk with uniform golden-angle distribution', () => {
  const total = 64;
  let sumX = 0;
  let sumY = 0;
  let prevRadius = 0;
  for (let i = 1; i <= total; i++) {
    const s = vogelDiskSample(i, total);
    assert.ok(s.r > 0 && s.r < 1);
    assert.ok(s.r >= prevRadius);
    prevRadius = s.r;
    assert.ok(Math.abs(s.theta - i * GOLDEN_ANGLE_RAD) < 1e-6);
    sumX += s.x;
    sumY += s.y;
  }
  assert.ok(Math.hypot(sumX / total, sumY / total) < 0.08, 'Vogel spiral centroid must stay near origin');
});

test('depth field downsampling, clamping, dilation, smoothing, sampling, and analytic fallback work', () => {
  const bigColor = clampDimensions(5120, 3840, MAX_PREVIEW_DIMENSION, MAX_EXPORT_DIMENSION);
  assert.equal(bigColor.width, 1600);
  assert.equal(bigColor.height, 1200);
  assert.equal(bigColor.scaled, true);

  const raw = new Float32Array(768 * 640);
  raw.fill(0.45);
  raw[0] = Number.NaN;
  raw[1] = 2.5;
  const down = downsampleDepthField(raw, 768, 640);
  assert.equal(down.width, 512);
  assert.equal(down.height, 427);
  for (const v of down.values) {
    assert.ok(Number.isFinite(v) && v >= 0 && v <= 1);
  }
  assert.throws(() => downsampleDepthField(new Float32Array(4), 10, 10), RangeError);

  const impulse = new Float32Array(25);
  impulse[12] = 1;
  dilateDepthField(impulse, 5, 5, 1);
  assert.equal(impulse[6], 1);
  assert.equal(impulse[18], 1);
  smoothDepthField(impulse, 5, 5, 2);
  assert.ok(impulse[12] < 1 && impulse[12] > 0.3);
  assert.equal(packDepthRgba(impulse).length, 100);

  const analytic = createAnalyticPortraitDepth(DEFAULT_DEPTH_W, DEFAULT_DEPTH_H);
  assert.equal(analytic.source, 'analytic-fallback');
  const center = sampleDepthAt(analytic, 0.5, 0.43);
  const corner = sampleDepthAt(analytic, 0.02, 0.02);
  assert.ok(center > corner + 0.45, 'Analytic portrait depth must separate subject dome from far corner');
  assert.equal(sampleDepthAt(null, 0.5, 0.5), DEFAULT_OPTICS.focusDepth);
});

test('dist/optical-lens-blur.min.js stays <15 KB gzipped and imports cleanly in SSR Node', async () => {
  const minPath = path.join(ROOT, 'dist', 'optical-lens-blur.min.js');
  const fullPath = path.join(ROOT, 'dist', 'optical-lens-blur.js');
  const dtsPath = path.join(ROOT, 'dist', 'optical-lens-blur.d.ts');
  assert.ok(fs.existsSync(minPath));
  assert.ok(fs.existsSync(fullPath));
  assert.ok(fs.existsSync(dtsPath));

  const gzBytes = zlib.gzipSync(fs.readFileSync(minPath), { level: 9 }).length;
  assert.ok(gzBytes < 15 * 1024, `Expected gzip < 15360 B, got ${gzBytes} B`);

  const mod = await import('../dist/optical-lens-blur.min.js');
  assert.equal(typeof mod.OpticalLensBlurElement, 'function');
  assert.equal(typeof mod.OpticalLensBlurRenderer, 'function');
  assert.equal(typeof mod.registerOpticalLensBlur, 'function');
  assert.equal(typeof mod.computeCircleOfConfusion, 'function');
  assert.equal(typeof mod.computeOpticalParams, 'function');
  assert.equal(typeof mod.createAnalyticPortraitDepth, 'function');
  assert.equal(mod.registerOpticalLensBlur(), false);
});

test('MIT metadata, <=5 core src+test files, outbound links, and zero-secret/internal hygiene', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.name, 'optical-lens-blur');
  assert.equal(pkg.license, 'MIT');
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.homepage, 'https://' + 'malette' + '.app/lens-blur/');
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);

  const license = fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8');
  assert.match(license, /^MIT License[\s\S]*Permission is hereby granted/);

  const allFiles = [];
  function walk(relDir) {
    const absDir = path.join(ROOT, relDir);
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === '.DS_Store') continue;
      const rel = relDir ? `${relDir}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(rel);
      else allFiles.push(rel);
    }
  }
  walk('');

  const coreFiles = allFiles.filter((f) => f.startsWith('src/') || f.startsWith('test/')).sort();
  assert.ok(coreFiles.length <= 5, `Expected <=5 files in src/+test/, got ${coreFiles.length}`);
  assert.deepEqual(coreFiles, [
    'src/index.d.ts',
    'src/index.js',
    'src/math.js',
    'test/browser.playwright.mjs',
    'test/optical-lens-blur.test.mjs',
  ]);

  const host = 'malette' + '.app';
  const lensLink = `https://${host}/lens-blur/`;
  const relightLink = `https://${host}/relight/`;
  const photo3dLink = `https://${host}/3d-photo/`;
  const linkAllowed = new Set(['README.md', 'SHOW-HN-DRAFT.md', 'demo/index.html']);
  for (const docFile of linkAllowed) {
    const text = fs.readFileSync(path.join(ROOT, docFile), 'utf8');
    assert.ok(text.includes(lensLink), `${docFile} must link to ${lensLink}`);
    assert.ok(text.includes(relightLink), `${docFile} must link to ${relightLink}`);
    assert.ok(text.includes(photo3dLink), `${docFile} must link to ${photo3dLink}`);
  }

  const bannedPatterns = [
    new RegExp('/' + '(?:Users|home)/[A-Za-z0-9._-]+'),
    new RegExp('AK' + 'IA[0-9A-Z]{16}'),
    new RegExp('LT' + 'AI[0-9A-Za-z]{12,}'),
    new RegExp('s' + 'k-[A-Za-z0-9]{20,}'),
    new RegExp('gh' + 'p_[A-Za-z0-9]{20,}'),
    new RegExp('github' + '_pat_[A-Za-z0-9_]{20,}'),
    new RegExp('AI' + 'za[0-9A-Za-z_-]{30,}'),
    new RegExp('-----BEGIN [A-Z ]*' + 'PRIVATE KEY-----'),
    new RegExp('malette' + '\\.art', 'i'),
    new RegExp('muscle' + 'king', 'i'),
    new RegExp('jin' + 'chan', 'i'),
    new RegExp('ab' + 'lula', 'i'),
    new RegExp('aliyun' + 'cs', 'i'),
    new RegExp('oss-' + 'cn-', 'i'),
    new RegExp('oss-' + 'accelerate', 'i'),
    new RegExp('cre' + 'em', 'i'),
    new RegExp('SEO-' + 'OSS-', 'i'),
    new RegExp('autopilot-' + 'backlog', 'i'),
    new RegExp('PORTFOLIO-' + 'STATE', 'i'),
    new RegExp('Anti' + 'gravity', 'i'),
    new RegExp('Carbon' + ' High', 'i'),
  ];

  const repoOwner = 'jin' + 'chan';
  for (const rel of allFiles) {
    const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const isPkg = rel === 'package.json';
    for (const pat of bannedPatterns) {
      if (isPkg && pat.source === repoOwner) continue;
      assert.doesNotMatch(text, pat, `Forbidden pattern ${pat} matched in ${rel}`);
    }
    if (!linkAllowed.has(rel) && !isPkg) {
      assert.ok(!text.includes(host), `External product link must not appear in ${rel}`);
    }
  }
});
