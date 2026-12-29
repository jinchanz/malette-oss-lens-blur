// optical-lens-blur (MIT License) — zero-dependency WebGL1 dual-pass optical bokeh component
export const MAX_PREVIEW_DIMENSION = 1600;
export const MAX_EXPORT_DIMENSION = 4096;
export const MAX_DEPTH_DIMENSION = 512;
export const DEFAULT_DEPTH_W = 160;
export const DEFAULT_DEPTH_H = 200;
export const GOLDEN_ANGLE_RAD = 2.39996323;

export const DEFAULT_OPTICS = Object.freeze({
  focusX: 0.5,
  focusY: 0.38,
  focusDepth: 0.82,
  aperture: 2.0,
  highlightBoost: 0.45,
  splitPos: 0.5,
});

export function clamp(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return n < min ? min : n > max ? max : n;
}

export function clamp01(value) {
  return clamp(value, 0, 1);
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / Math.max(1e-5, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function clampDimensions(width, height, maxDimension = MAX_PREVIEW_DIMENSION, hardCap = MAX_EXPORT_DIMENSION) {
  const w = Math.max(1, Math.round(Number(width) || 1));
  const h = Math.max(1, Math.round(Number(height) || 1));
  const cap = Math.max(1, Math.min(Math.round(Number(maxDimension) || hardCap), hardCap));
  const longest = Math.max(w, h);
  if (longest <= cap) {
    return { width: w, height: h, scaled: false };
  }
  const scale = cap / longest;
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
    scaled: true,
  };
}

export function resolveAspectRatio(aspectAttr, imgWidth = 0, imgHeight = 0) {
  const raw = typeof aspectAttr === 'string' ? aspectAttr.trim().toLowerCase() : '';
  if (raw && raw !== 'auto') {
    const parts = raw.split(/[:/]/);
    if (parts.length === 2) {
      const a = Number(parts[0]);
      const b = Number(parts[1]);
      if (Number.isFinite(a) && Number.isFinite(b) && a > 0 && b > 0) {
        return clamp(a / b, 0.25, 4);
      }
    }
    const single = Number(raw);
    if (Number.isFinite(single) && single > 0) {
      return clamp(single, 0.25, 4);
    }
  }
  if (imgWidth > 0 && imgHeight > 0) {
    return clamp(imgWidth / imgHeight, 0.25, 4);
  }
  return 0.8;
}

export function computeOpticalParams({
  aperture = DEFAULT_OPTICS.aperture,
  shortSidePx = 800,
  maxRadius = null,
  dofSlab = null,
} = {}) {
  const clampedAperture = clamp(aperture, 1.2, 16.0);
  const stopNorm = (clampedAperture - 1.2) / (16.0 - 1.2);
  const invScale = (1.2 / clampedAperture - 1.2 / 18.0) / (1.0 - 1.2 / 18.0);
  const derivedSlab = 0.028 + 0.14 * stopNorm;
  const side = Math.max(1, Number(shortSidePx) || 800);
  const derivedRadius = Math.max(1.2, side * 0.044 * Math.max(0.06, invScale));

  const hasMaxRadiusOverride = maxRadius !== null && maxRadius !== undefined && Number.isFinite(Number(maxRadius));
  const hasDofSlabOverride = dofSlab !== null && dofSlab !== undefined && Number.isFinite(Number(dofSlab));

  return {
    aperture: clampedAperture,
    stopNorm,
    dofSlab: hasDofSlabOverride ? clamp(maxFinite(dofSlab, derivedSlab), 0.005, 0.45) : derivedSlab,
    maxRadiusPx: hasMaxRadiusOverride ? clamp(maxFinite(maxRadius, derivedRadius), 0, 96) : derivedRadius,
  };
}

function maxFinite(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function computeCircleOfConfusion({
  depth,
  focusDepth,
  dofSlab,
  u = 0.5,
  v = 0.5,
  focusX = DEFAULT_OPTICS.focusX,
  focusY = DEFAULT_OPTICS.focusY,
  aspect = 1,
  radialAssist = false,
} = {}) {
  const slab = clamp(dofSlab, 0.001, 0.95);
  const planeDiff = Math.abs(clamp01(depth) - clamp01(focusDepth));
  const planeCoc = clamp01((planeDiff - slab) / Math.max(0.001, 1 - slab));
  if (!radialAssist) return planeCoc;

  const safeAspect = Math.max(0.1, Number(aspect) || 1);
  const dx = (u - focusX) * Math.max(1, safeAspect);
  const dy = (v - focusY) * Math.max(1, 1 / safeAspect);
  const dist = Math.hypot(dx, dy);
  const radialCoc = smoothstep(0.055, 0.62, dist);
  const gate = smoothstep(0.015, 0.14, dist);
  return clamp01((0.58 * planeCoc + 0.42 * radialCoc) * gate);
}

export function vogelDiskSample(index, totalTaps) {
  const total = Math.max(1, Math.round(Number(totalTaps) || 1));
  const i = clamp(index, 1, total);
  const r = Math.sqrt((i - 0.5) / total);
  const theta = i * GOLDEN_ANGLE_RAD;
  return { r, theta, x: Math.cos(theta) * r, y: Math.sin(theta) * r };
}

export function dilateDepthField(values, width, height, passes = 1) {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const totalPasses = Math.max(0, Math.round(passes));
  const scratch = new Float32Array(w * h);
  for (let p = 0; p < totalPasses; p++) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let best = values[y * w + x];
        for (let dy = -1; dy <= 1; dy++) {
          const yy = Math.min(h - 1, Math.max(0, y + dy));
          for (let dx = -1; dx <= 1; dx++) {
            const xx = Math.min(w - 1, Math.max(0, x + dx));
            const val = values[yy * w + xx];
            if (val > best) best = val;
          }
        }
        scratch[y * w + x] = best;
      }
    }
    values.set(scratch);
  }
  return values;
}

export function smoothDepthField(values, width, height, passes = 2) {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const totalPasses = Math.max(0, Math.round(passes));
  const scratch = new Float32Array(w * h);
  for (let p = 0; p < totalPasses; p++) {
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const l = x > 0 ? values[row + x - 1] : values[row + x];
        const r = x + 1 < w ? values[row + x + 1] : values[row + x];
        scratch[row + x] = 0.25 * l + 0.5 * values[row + x] + 0.25 * r;
      }
    }
    for (let y = 0; y < h; y++) {
      const yU = y > 0 ? y - 1 : y;
      const yD = y + 1 < h ? y + 1 : y;
      const row = y * w;
      const rowU = yU * w;
      const rowD = yD * w;
      for (let x = 0; x < w; x++) {
        values[row + x] = 0.25 * scratch[rowU + x] + 0.5 * scratch[row + x] + 0.25 * scratch[rowD + x];
      }
    }
  }
  return values;
}

export function packDepthRgba(values) {
  const rgba = new Uint8Array(values.length * 4);
  for (let i = 0; i < values.length; i++) {
    const byte = Math.round(clamp01(values[i]) * 255);
    const j = i * 4;
    rgba[j] = byte;
    rgba[j + 1] = byte;
    rgba[j + 2] = byte;
    rgba[j + 3] = 255;
  }
  return rgba;
}

export function downsampleDepthField(values, width, height, maxDim = MAX_DEPTH_DIMENSION) {
  const srcW = Math.round(Number(width));
  const srcH = Math.round(Number(height));
  if (!Number.isFinite(srcW) || !Number.isFinite(srcH) || srcW < 1 || srcH < 1) {
    throw new RangeError('Depth field dimensions must be positive integers');
  }
  if (!values || values.length < srcW * srcH) {
    throw new RangeError(`Expected at least ${srcW * srcH} depth values, got ${values?.length ?? 0}`);
  }
  const dims = clampDimensions(srcW, srcH, maxDim, MAX_DEPTH_DIMENSION);
  const out = new Float32Array(dims.width * dims.height);

  for (let y = 0; y < dims.height; y++) {
    const fy = dims.height > 1 ? (y / (dims.height - 1)) * (srcH - 1) : 0;
    const y0 = Math.floor(fy);
    const y1 = Math.min(srcH - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < dims.width; x++) {
      const fx = dims.width > 1 ? (x / (dims.width - 1)) * (srcW - 1) : 0;
      const x0 = Math.floor(fx);
      const x1 = Math.min(srcW - 1, x0 + 1);
      const tx = fx - x0;
      const v00 = clamp01(values[y0 * srcW + x0]);
      const v10 = clamp01(values[y0 * srcW + x1]);
      const v01 = clamp01(values[y1 * srcW + x0]);
      const v11 = clamp01(values[y1 * srcW + x1]);
      out[y * dims.width + x] = (v00 * (1 - tx) + v10 * tx) * (1 - ty) + (v01 * (1 - tx) + v11 * tx) * ty;
    }
  }
  return {
    width: dims.width,
    height: dims.height,
    values: out,
    rgba: packDepthRgba(out),
    source: 'depth-map',
  };
}

export function sampleDepthAt(depthField, u, v) {
  if (!depthField || !depthField.values || depthField.width < 1 || depthField.height < 1) {
    return DEFAULT_OPTICS.focusDepth;
  }
  const fx = clamp01(u) * Math.max(0, depthField.width - 1);
  const fy = clamp01(v) * Math.max(0, depthField.height - 1);
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(depthField.width - 1, x0 + 1);
  const y1 = Math.min(depthField.height - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;
  const w = depthField.width;
  const vals = depthField.values;
  const v00 = vals[y0 * w + x0];
  const v10 = vals[y0 * w + x1];
  const v01 = vals[y1 * w + x0];
  const v11 = vals[y1 * w + x1];
  return clamp01((v00 * (1 - tx) + v10 * tx) * (1 - ty) + (v01 * (1 - tx) + v11 * tx) * ty);
}

export function createAnalyticPortraitDepth(width = DEFAULT_DEPTH_W, height = DEFAULT_DEPTH_H, lumaGrid = null) {
  const dims = clampDimensions(width, height, MAX_DEPTH_DIMENSION, MAX_DEPTH_DIMENSION);
  const w = dims.width;
  const h = dims.height;
  const values = new Float32Array(w * h);
  const hasLuma = lumaGrid && lumaGrid.length >= w * h;

  for (let y = 0; y < h; y++) {
    const ny = h > 1 ? y / (h - 1) : 0.5;
    const dy = (ny - 0.43) / 0.39;
    const groundRamp = 0.22 * smoothstep(0.18, 0.98, ny);
    for (let x = 0; x < w; x++) {
      const nx = w > 1 ? x / (w - 1) : 0.5;
      const dx = (nx - 0.5) / 0.36;
      const dome = 0.66 * Math.exp(-0.5 * (dx * dx + dy * dy));
      const tonal = hasLuma ? (clamp01(lumaGrid[y * w + x]) - 0.5) * 0.14 : 0;
      values[y * w + x] = clamp01(0.10 + dome + groundRamp + tonal);
    }
  }
  smoothDepthField(values, w, h, 3);
  return {
    width: w,
    height: h,
    values,
    rgba: packDepthRgba(values),
    source: 'analytic-fallback',
  };
}

const VERT_QUAD_SCREEN = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// FBO attachments sit in texture UV orientation, so render Pass 1 without Y inversion.
const VERT_QUAD_FBO = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const PRECISION_HEADER = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
`;

const COC_GLSL = `
uniform sampler2D uDepthTex;
uniform float uFocusDepth;
uniform vec2 uFocusPoint;
uniform float uAspect;
uniform float uDofSlab;
uniform float uRadialAssist;

float computeCoc(vec2 uv, float depthVal) {
  float planeDiff = abs(depthVal - uFocusDepth);
  float planeCoc = clamp((planeDiff - uDofSlab) / max(0.001, 1.0 - uDofSlab), 0.0, 1.0);
  if (uRadialAssist <= 0.001) {
    return planeCoc;
  }
  vec2 delta = (uv - uFocusPoint) * vec2(max(1.0, uAspect), max(1.0, 1.0 / max(0.1, uAspect)));
  float dist = length(delta);
  float radialCoc = smoothstep(0.055, 0.62, dist);
  float gate = smoothstep(0.015, 0.14, dist);
  return clamp(mix(planeCoc, radialCoc, 0.42) * gate, 0.0, 1.0);
}
`;

const FRAG_PREFILTER = `
${PRECISION_HEADER}
uniform sampler2D uColorTex;
uniform vec2 uTexelSize;
uniform float uMaxRadiusPx;
uniform float uHighlightBoost;
${COC_GLSL}
varying vec2 vUv;

void main() {
  vec2 uv = clamp(vUv, vec2(0.0005), vec2(0.9995));
  vec3 baseSrgb = texture2D(uColorTex, uv).rgb;
  float d = texture2D(uDepthTex, uv).r;
  float coc = computeCoc(uv, d);
  float subRad = coc * uMaxRadiusPx * 0.28;

  if (subRad < 0.45) {
    gl_FragColor = vec4(baseSrgb, coc);
    return;
  }

  vec3 acc = pow(max(baseSrgb, vec3(0.0)), vec3(2.2));
  float wSum = 1.0;

  for (int i = 1; i <= 24; i++) {
    float fi = float(i);
    float r = sqrt((fi - 0.5) / 24.0);
    float theta = fi * 2.39996323;
    vec2 sUv = clamp(uv + vec2(cos(theta), sin(theta)) * (r * subRad) * uTexelSize, vec2(0.001), vec2(0.999));
    float sDepth = texture2D(uDepthTex, sUv).r;
    float sCoc = computeCoc(sUv, sDepth);
    float samePlane = 1.0 - smoothstep(0.05, 0.22, abs(sDepth - d));
    float cocMatch = smoothstep(0.01, 0.16, sCoc);
    float w = mix(0.05, 1.0, samePlane * cocMatch);
    vec3 sSrgb = texture2D(uColorTex, sUv).rgb;
    float lum = dot(sSrgb, vec3(0.2126, 0.7152, 0.0722));
    float gain = 1.0 + uHighlightBoost * 1.4 * smoothstep(0.60, 0.98, lum) * coc;
    acc += pow(max(sSrgb, vec3(0.0)), vec3(2.2)) * (w * gain);
    wSum += w * gain;
  }

  vec3 outSrgb = pow(clamp(acc / max(wSum, 0.0001), 0.0, 1.0), vec3(1.0 / 2.2));
  gl_FragColor = vec4(outSrgb, coc);
}
`;

const FRAG_COMPOSITE = `
${PRECISION_HEADER}
uniform sampler2D uColorTex;
uniform sampler2D uPrefilterTex;
uniform vec2 uTexelSize;
uniform float uMaxRadiusPx;
uniform float uHighlightBoost;
uniform float uSplitMode;
uniform float uSplitPos;
${COC_GLSL}
varying vec2 vUv;

void main() {
  vec2 uv = clamp(vUv, vec2(0.0005), vec2(0.9995));
  vec3 sharpSrgb = texture2D(uColorTex, uv).rgb;

  if (uSplitMode > 0.5 && uv.x < uSplitPos) {
    gl_FragColor = vec4(sharpSrgb, 1.0);
    return;
  }

  float centerDepth = texture2D(uDepthTex, uv).r;
  float centerCoc = computeCoc(uv, centerDepth);

  float nearDilatedCoc = (centerDepth > uFocusDepth + uDofSlab) ? centerCoc : 0.0;
  for (int k = 1; k <= 16; k++) {
    float fk = float(k);
    float rk = sqrt(fk / 16.0);
    float ang = fk * 2.39996323;
    vec2 pUv = clamp(uv + vec2(cos(ang), sin(ang)) * (rk * uMaxRadiusPx) * uTexelSize, vec2(0.001), vec2(0.999));
    float pDepth = texture2D(uDepthTex, pUv).r;
    if (pDepth > uFocusDepth + uDofSlab) {
      float pCoc = computeCoc(pUv, pDepth);
      if (pCoc >= rk * 0.92) {
        nearDilatedCoc = max(nearDilatedCoc, pCoc);
      }
    }
  }

  float searchRadiusPx = max(centerCoc, nearDilatedCoc) * uMaxRadiusPx;
  if (searchRadiusPx < 0.45) {
    gl_FragColor = vec4(sharpSrgb, 1.0);
    return;
  }

  vec3 preCenter = texture2D(uPrefilterTex, uv).rgb;
  vec3 centerLin = pow(max(mix(sharpSrgb, preCenter, smoothstep(0.04, 0.25, centerCoc)), vec3(0.0)), vec3(2.2));
  bool centerIsNear = centerDepth > uFocusDepth + uDofSlab;

  vec3 bgAcc = centerIsNear ? vec3(0.0) : centerLin;
  float bgWeight = centerIsNear ? 0.0 : 1.0;

  vec3 fgAcc = centerIsNear ? centerLin : vec3(0.0);
  float fgWeight = centerIsNear ? 1.0 : 0.0;
  float fgHits = centerIsNear ? 1.0 : 0.0;
  float totalTaps = 1.0;

  for (int i = 1; i <= 64; i++) {
    float fi = float(i);
    float r = sqrt((fi - 0.5) / 64.0);
    float theta = fi * 2.39996323;
    float distPx = r * searchRadiusPx;
    vec2 sUv = clamp(uv + vec2(cos(theta), sin(theta)) * distPx * uTexelSize, vec2(0.001), vec2(0.999));

    float sDepth = texture2D(uDepthTex, sUv).r;
    float sCoc = computeCoc(sUv, sDepth);
    float sRadPx = sCoc * uMaxRadiusPx;

    vec3 sPre = texture2D(uPrefilterTex, sUv).rgb;
    vec3 sSharp = texture2D(uColorTex, sUv).rgb;
    vec3 sSrgb = mix(sSharp, sPre, smoothstep(0.03, 0.20, sCoc));
    vec3 sLin = pow(max(sSrgb, vec3(0.0)), vec3(2.2));

    float luma = dot(sSrgb, vec3(0.2126, 0.7152, 0.0722));
    float spec = smoothstep(0.58, 0.985, luma);
    float ring = 0.90 + 0.18 * smoothstep(0.55, 0.96, r);
    float hdrGain = 1.0 + uHighlightBoost * 3.6 * spec * sCoc * ring;

    bool sampleIsNear = sDepth > uFocusDepth + uDofSlab;
    totalTaps += 1.0;

    if (sampleIsNear) {
      float reach = smoothstep(distPx - 1.6, distPx + 1.6, sRadPx + 0.8);
      if (reach > 0.005) {
        fgHits += reach;
        float w = reach * hdrGain;
        fgAcc += sLin * w;
        fgWeight += w;
      }
    } else {
      float bgReach = centerIsNear
        ? 1.0
        : smoothstep(distPx - 1.5, distPx + 1.5, max(centerCoc * uMaxRadiusPx * 0.9, sRadPx));
      float sharpGuard = (sDepth > centerDepth + 0.04) ? smoothstep(0.015, 0.22, sCoc) : 1.0;
      float w = mix(0.18, 1.0, bgReach) * mix(0.04, 1.0, sharpGuard) * hdrGain;
      bgAcc += sLin * w;
      bgWeight += w;
    }
  }

  vec3 bgLin = (bgWeight > 0.001) ? (bgAcc / bgWeight) : centerLin;
  vec3 fgLin = (fgWeight > 0.001) ? (fgAcc / fgWeight) : centerLin;
  float fgAlpha = smoothstep(0.02, 0.92, fgHits / totalTaps);
  if (centerIsNear && bgWeight <= 0.001) fgAlpha = 1.0;

  vec3 outLin = mix(bgLin, fgLin, fgAlpha);
  gl_FragColor = vec4(pow(clamp(outLin, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
}
`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Shader alloc failed');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) || 'Shader compile error';
    gl.deleteShader(shader);
    throw new Error(info);
  }
  return shader;
}

function linkProgram(gl, vertSrc, fragSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    throw new Error('Program alloc failed');
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program) || 'Program link error';
    gl.deleteProgram(program);
    throw new Error(info);
  }
  return program;
}

function configureTexture(gl) {
  const tex = gl.createTexture();
  if (!tex) throw new Error('Texture alloc failed');
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return tex;
}

function queryPassUniforms(gl, prog) {
  return {
    aPos: gl.getAttribLocation(prog, 'aPos'),
    uColorTex: gl.getUniformLocation(prog, 'uColorTex'),
    uPrefilterTex: gl.getUniformLocation(prog, 'uPrefilterTex'),
    uDepthTex: gl.getUniformLocation(prog, 'uDepthTex'),
    uTexelSize: gl.getUniformLocation(prog, 'uTexelSize'),
    uFocusDepth: gl.getUniformLocation(prog, 'uFocusDepth'),
    uFocusPoint: gl.getUniformLocation(prog, 'uFocusPoint'),
    uAspect: gl.getUniformLocation(prog, 'uAspect'),
    uDofSlab: gl.getUniformLocation(prog, 'uDofSlab'),
    uMaxRadiusPx: gl.getUniformLocation(prog, 'uMaxRadiusPx'),
    uHighlightBoost: gl.getUniformLocation(prog, 'uHighlightBoost'),
    uRadialAssist: gl.getUniformLocation(prog, 'uRadialAssist'),
    uSplitMode: gl.getUniformLocation(prog, 'uSplitMode'),
    uSplitPos: gl.getUniformLocation(prog, 'uSplitPos'),
  };
}

function render2dLayeredBlur(targetCanvas, params) {
  const width = Math.max(1, Math.round(params.width));
  const height = Math.max(1, Math.round(params.height));
  if (targetCanvas.width !== width || targetCanvas.height !== height) {
    targetCanvas.width = width;
    targetCanvas.height = height;
  }
  const ctx = targetCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(params.colorSource, 0, 0, width, height);

  const optics = computeOpticalParams({
    aperture: params.aperture,
    shortSidePx: Math.min(width, height),
    maxRadius: params.maxRadius,
    dofSlab: params.dofSlab,
  });
  if (optics.maxRadiusPx < 0.6) return;

  const sharpData = ctx.getImageData(0, 0, width, height);
  const boost = clamp(params.highlightBoost, 0, 2);

  const makeLayer = (blurPx, bright, contrast) => {
    const layer = document.createElement('canvas');
    layer.width = width;
    layer.height = height;
    const lctx = layer.getContext('2d', { willReadFrequently: true });
    if (!lctx) return null;
    lctx.filter = `blur(${blurPx.toFixed(1)}px) brightness(${bright.toFixed(3)}) contrast(${contrast.toFixed(3)})`;
    lctx.drawImage(params.colorSource, 0, 0, width, height);
    const data = lctx.getImageData(0, 0, width, height).data;
    layer.width = 1;
    layer.height = 1;
    return data;
  };

  const midData = makeLayer(Math.max(1.2, optics.maxRadiusPx * 0.42), 1 + boost * 0.05, 1);
  const farData = makeLayer(Math.max(2.2, optics.maxRadiusPx * 0.92), 1 + boost * 0.09, 1 + boost * 0.1);
  if (!midData || !farData) return;

  const out = sharpData.data;
  const aspect = width / Math.max(1, height);
  const radialAssist = params.depth.source === 'analytic-fallback';
  const splitX = params.split ? Math.floor(width * clamp(params.splitPos, 0.05, 0.95)) : 0;

  for (let y = 0; y < height; y++) {
    const v = height > 1 ? y / (height - 1) : 0;
    for (let x = 0; x < width; x++) {
      if (params.split && x < splitX) continue;
      const u = width > 1 ? x / (width - 1) : 0;
      const d = sampleDepthAt(params.depth, u, v);
      const coc = computeCircleOfConfusion({
        depth: d,
        focusDepth: params.focusDepth,
        dofSlab: optics.dofSlab,
        u,
        v,
        focusX: params.focusX,
        focusY: params.focusY,
        aspect,
        radialAssist,
      });
      if (coc <= 0.015) continue;

      const idx = (y * width + x) * 4;
      if (coc < 0.5) {
        const t = coc * 2;
        out[idx] = Math.round(out[idx] * (1 - t) + midData[idx] * t);
        out[idx + 1] = Math.round(out[idx + 1] * (1 - t) + midData[idx + 1] * t);
        out[idx + 2] = Math.round(out[idx + 2] * (1 - t) + midData[idx + 2] * t);
      } else {
        const t = (coc - 0.5) * 2;
        out[idx] = Math.round(midData[idx] * (1 - t) + farData[idx] * t);
        out[idx + 1] = Math.round(midData[idx + 1] * (1 - t) + farData[idx + 1] * t);
        out[idx + 2] = Math.round(midData[idx + 2] * (1 - t) + farData[idx + 2] * t);
      }
    }
  }
  ctx.putImageData(sharpData, 0, 0);
}

export class OpticalLensBlurRenderer {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.prefer2d = Boolean(options.prefer2d);
    this.mode = 'none';
    this.webglVersion = 0;
    this.maxTextureSize = MAX_EXPORT_DIMENSION;
    this.contextLost = false;
    this.gl = null;
    this.prefilterProg = null;
    this.compositeProg = null;
    this.posBuf = null;
    this.colorTex = null;
    this.depthTex = null;
    this.fbo = null;
    this.fboTex = null;
    this.fboW = 0;
    this.fboH = 0;
    this.preLocs = null;
    this.compLocs = null;
    this.init();
  }

  init() {
    this.dispose();
    this.contextLost = false;

    if (!this.prefer2d) {
      const attrs = {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: true,
        premultipliedAlpha: false,
        powerPreference: 'high-performance',
      };
      let gl = null;
      try {
        gl = this.canvas.getContext('webgl', attrs) || this.canvas.getContext('experimental-webgl', attrs);
      } catch {
        gl = null;
      }

      if (gl && !gl.isContextLost?.()) {
        try {
          const prefilterProg = linkProgram(gl, VERT_QUAD_FBO, FRAG_PREFILTER);
          const compositeProg = linkProgram(gl, VERT_QUAD_SCREEN, FRAG_COMPOSITE);
          const posBuf = gl.createBuffer();
          if (!posBuf) throw new Error('Buffer alloc failed');
          gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

          const gpuMax = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 2048;
          this.gl = gl;
          this.prefilterProg = prefilterProg;
          this.compositeProg = compositeProg;
          this.posBuf = posBuf;
          this.preLocs = queryPassUniforms(gl, prefilterProg);
          this.compLocs = queryPassUniforms(gl, compositeProg);
          this.maxTextureSize = Math.min(MAX_EXPORT_DIMENSION, Math.max(64, gpuMax));
          this.webglVersion = 1;
          this.mode = 'webgl';
          return;
        } catch {
          this.dispose();
        }
      }
    }

    try {
      const ctx2d = this.canvas.getContext('2d');
      this.mode = ctx2d ? '2d' : 'none';
    } catch {
      this.mode = 'none';
    }
    this.webglVersion = 0;
    this.maxTextureSize = MAX_EXPORT_DIMENSION;
  }

  markContextLost() {
    this.contextLost = true;
    this.gl = null;
    this.prefilterProg = null;
    this.compositeProg = null;
    this.posBuf = null;
    this.colorTex = null;
    this.depthTex = null;
    this.fbo = null;
    this.fboTex = null;
    this.fboW = 0;
    this.fboH = 0;
    this.preLocs = null;
    this.compLocs = null;
    this.mode = '2d';
    this.webglVersion = 0;
  }

  uploadColor(source, width, height) {
    if (!this.gl || this.contextLost || !source) return;
    const gl = this.gl;
    const w = Math.max(1, Math.round(width || source.width || source.naturalWidth || 1));
    const h = Math.max(1, Math.round(height || source.height || source.naturalHeight || 1));
    const tmp = document.createElement('canvas');
    tmp.width = w;
    tmp.height = h;
    const tctx = tmp.getContext('2d');
    if (!tctx) return;
    tctx.drawImage(source, 0, 0, w, h);

    if (this.colorTex) gl.deleteTexture(this.colorTex);
    this.colorTex = configureTexture(gl);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tmp);
    tmp.width = 1;
    tmp.height = 1;
  }

  uploadDepth(depth) {
    if (!this.gl || this.contextLost || !depth?.rgba) return;
    const gl = this.gl;
    if (this.depthTex) gl.deleteTexture(this.depthTex);
    this.depthTex = configureTexture(gl);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      depth.width,
      depth.height,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      depth.rgba,
    );
  }

  ensurePrefilterFbo(width, height) {
    const gl = this.gl;
    if (!gl || this.contextLost) return false;
    if (this.fbo && this.fboTex && this.fboW === width && this.fboH === height) return true;
    if (this.fbo) gl.deleteFramebuffer(this.fbo);
    if (this.fboTex) gl.deleteTexture(this.fboTex);
    this.fbo = null;
    this.fboTex = null;

    let fboTex = null;
    let fbo = null;
    try {
      fboTex = configureTexture(gl);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      fbo = gl.createFramebuffer();
      if (!fbo) throw new Error('FBO alloc failed');
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, fboTex, 0);
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (!ok) throw new Error('FBO incomplete');
      this.fbo = fbo;
      this.fboTex = fboTex;
      this.fboW = width;
      this.fboH = height;
      return true;
    } catch {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (fbo) gl.deleteFramebuffer(fbo);
      if (fboTex) gl.deleteTexture(fboTex);
      return false;
    }
  }

  render(params) {
    const width = Math.max(1, Math.round(params.width));
    const height = Math.max(1, Math.round(params.height));
    const optics = computeOpticalParams({
      aperture: params.aperture,
      shortSidePx: Math.min(width, height),
      maxRadius: params.maxRadius,
      dofSlab: params.dofSlab,
    });
    const highlightBoost = clamp(params.highlightBoost, 0, 2);
    const splitPos = clamp(params.splitPos, 0.05, 0.95);
    const radialAssist = params.depth.source === 'analytic-fallback' ? 1.0 : 0.0;

    if (this.mode === 'webgl' && this.gl && !this.contextLost && this.colorTex && this.depthTex) {
      const gl = this.gl;
      let tempExportTex = null;
      try {
        if (params.isExport && params.colorSource) {
          const tmp = document.createElement('canvas');
          tmp.width = width;
          tmp.height = height;
          const fctx = tmp.getContext('2d');
          if (fctx) {
            fctx.drawImage(params.colorSource, 0, 0, width, height);
            tempExportTex = configureTexture(gl);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tmp);
            tmp.width = 1;
            tmp.height = 1;
          }
        }

        const activeColorTex = tempExportTex || this.colorTex;
        const hasFbo = this.ensurePrefilterFbo(width, height);
        if (this.canvas.width !== width || this.canvas.height !== height) {
          this.canvas.width = width;
          this.canvas.height = height;
        }

        const bindCommon = (locs) => {
          gl.uniform2f(locs.uTexelSize, 1 / width, 1 / height);
          gl.uniform1f(locs.uFocusDepth, params.focusDepth);
          gl.uniform2f(locs.uFocusPoint, params.focusX, params.focusY);
          gl.uniform1f(locs.uAspect, width / height);
          gl.uniform1f(locs.uDofSlab, optics.dofSlab);
          gl.uniform1f(locs.uMaxRadiusPx, optics.maxRadiusPx);
          gl.uniform1f(locs.uHighlightBoost, highlightBoost);
          gl.uniform1f(locs.uRadialAssist, radialAssist);
        };

        gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuf);

        if (hasFbo && this.fbo && this.fboTex) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
          gl.viewport(0, 0, width, height);
          gl.useProgram(this.prefilterProg);
          gl.enableVertexAttribArray(this.preLocs.aPos);
          gl.vertexAttribPointer(this.preLocs.aPos, 2, gl.FLOAT, false, 0, 0);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, activeColorTex);
          gl.uniform1i(this.preLocs.uColorTex, 0);
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, this.depthTex);
          gl.uniform1i(this.preLocs.uDepthTex, 1);
          bindCommon(this.preLocs);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }

        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, width, height);
        gl.useProgram(this.compositeProg);
        gl.enableVertexAttribArray(this.compLocs.aPos);
        gl.vertexAttribPointer(this.compLocs.aPos, 2, gl.FLOAT, false, 0, 0);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, activeColorTex);
        gl.uniform1i(this.compLocs.uColorTex, 0);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.depthTex);
        gl.uniform1i(this.compLocs.uDepthTex, 1);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, hasFbo && this.fboTex ? this.fboTex : activeColorTex);
        gl.uniform1i(this.compLocs.uPrefilterTex, 2);
        bindCommon(this.compLocs);
        gl.uniform1f(this.compLocs.uSplitMode, params.split ? 1.0 : 0.0);
        gl.uniform1f(this.compLocs.uSplitPos, splitPos);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } finally {
        if (tempExportTex) gl.deleteTexture(tempExportTex);
      }
      return;
    }

    if (this.mode === '2d' && !this.contextLost) {
      render2dLayeredBlur(this.canvas, params);
    }
  }

  dispose() {
    if (this.gl && !this.contextLost) {
      const gl = this.gl;
      try {
        if (!gl.isContextLost?.()) {
          if (this.fbo) gl.deleteFramebuffer(this.fbo);
          if (this.fboTex) gl.deleteTexture(this.fboTex);
          if (this.colorTex) gl.deleteTexture(this.colorTex);
          if (this.depthTex) gl.deleteTexture(this.depthTex);
          if (this.posBuf) gl.deleteBuffer(this.posBuf);
          if (this.prefilterProg) gl.deleteProgram(this.prefilterProg);
          if (this.compositeProg) gl.deleteProgram(this.compositeProg);
        }
      } catch {
        // Context may already be torn down by the browser.
      }
    }
    this.gl = null;
    this.prefilterProg = null;
    this.compositeProg = null;
    this.posBuf = null;
    this.colorTex = null;
    this.depthTex = null;
    this.fbo = null;
    this.fboTex = null;
    this.fboW = 0;
    this.fboH = 0;
    this.preLocs = null;
    this.compLocs = null;
    this.webglVersion = 0;
    this.mode = 'none';
  }
}

const STYLES = `
:host {
  display: block;
  position: relative;
  width: 100%;
  aspect-ratio: var(--olb-aspect, 4 / 5);
  overflow: hidden;
  border-radius: var(--olb-radius, 12px);
  background: var(--olb-bg, #0c0d10);
  contain: layout paint;
}
:host([hidden]) {
  display: none !important;
}
.stage {
  position: relative;
  width: 100%;
  height: 100%;
  outline: none;
  touch-action: manipulation;
  -webkit-user-select: none;
  user-select: none;
}
.stage:focus-visible {
  box-shadow: inset 0 0 0 2px var(--olb-focus-color, #f6d365);
}
canvas {
  display: block;
  width: 100%;
  height: 100%;
  cursor: crosshair;
  touch-action: none;
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
}
canvas[hidden] {
  display: none !important;
}
:host([interactive="false"]) canvas,
:host([disabled]) canvas {
  touch-action: auto;
  cursor: default;
}
.reticle {
  position: absolute;
  left: var(--olb-fx, 50%);
  top: var(--olb-fy, 38%);
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 1.5px solid var(--olb-reticle-color, rgba(255, 255, 255, 0.94));
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.45), inset 0 0 0 1px rgba(0, 0, 0, 0.28);
  transform: translate(-50%, -50%);
  pointer-events: none;
  opacity: 0;
}
.reticle::after {
  content: "";
  position: absolute;
  left: 50%;
  top: 50%;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--olb-focus-dot, #f6c453);
  box-shadow: 0 0 4px rgba(0, 0, 0, 0.8);
  transform: translate(-50%, -50%);
}
:host([show-reticle]) .reticle,
.stage[data-focused="1"] .reticle {
  opacity: 1;
}
@keyframes olbPulseA {
  0% { transform: translate(-50%, -50%) scale(1.32); opacity: 0.85; }
  100% { transform: translate(-50%, -50%) scale(1); opacity: 1; }
}
@keyframes olbPulseB {
  0% { transform: translate(-50%, -50%) scale(1.32); opacity: 0.85; }
  100% { transform: translate(-50%, -50%) scale(1); opacity: 1; }
}
@media (prefers-reduced-motion: no-preference) {
  .reticle[data-pulse="1"] { animation: olbPulseA 220ms cubic-bezier(0.2, 0.8, 0.2, 1); }
  .reticle[data-pulse="2"] { animation: olbPulseB 220ms cubic-bezier(0.2, 0.8, 0.2, 1); }
}
.split-line {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.split-line::before {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  left: var(--olb-split, 50%);
  width: 2px;
  transform: translateX(-50%);
  background: rgba(255, 255, 255, 0.92);
  box-shadow: 0 0 8px rgba(0, 0, 0, 0.65);
}
.split-line::after {
  content: "◂ ▸";
  position: absolute;
  top: 50%;
  left: var(--olb-split, 50%);
  transform: translate(-50%, -50%);
  padding: 4px 8px;
  border-radius: 999px;
  font: 700 10px/1 ui-sans-serif, system-ui, sans-serif;
  letter-spacing: 0.1em;
  color: #111318;
  background: rgba(255, 255, 255, 0.94);
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.42);
}
.split-tag {
  position: absolute;
  top: 10px;
  padding: 2px 7px;
  border-radius: 999px;
  font: 600 11px/1.3 ui-monospace, SFMono-Regular, Menlo, monospace;
  letter-spacing: 0.04em;
  color: #fff;
  background: rgba(12, 13, 16, 0.68);
  border: 1px solid rgba(255, 255, 255, 0.24);
}
.split-tag.left { left: 10px; }
.split-tag.right { right: 10px; }
::slotted(*) {
  position: relative;
  z-index: 1;
}
`;

const TEMPLATE_HTML = `
<div class="stage" part="stage" role="group" tabindex="0">
  <canvas class="main-canvas" part="canvas"></canvas>
  <div class="split-line" part="split-line" aria-hidden="true" hidden>
    <span class="split-tag left">ORIG</span>
    <span class="split-tag right">BOKEH</span>
  </div>
  <div class="reticle" part="reticle" aria-hidden="true"></div>
  <slot></slot>
</div>
`;

let sharedSheet = null;
let sharedTemplate = null;

function getTemplate() {
  if (!sharedTemplate && typeof document !== 'undefined') {
    sharedTemplate = document.createElement('template');
    sharedTemplate.innerHTML = TEMPLATE_HTML;
  }
  return sharedTemplate;
}

function getSharedSheet() {
  if (!sharedSheet && typeof CSSStyleSheet !== 'undefined') {
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(STYLES);
      sharedSheet = sheet;
    } catch {
      sharedSheet = null;
    }
  }
  return sharedSheet;
}

function parseTruthyAttr(raw) {
  if (raw === null) return false;
  const v = String(raw).trim().toLowerCase();
  return v !== 'false' && v !== '0';
}

function parseOptionalNumber(raw, min, max) {
  if (raw === null || raw === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return clamp(n, min, max);
}

async function loadImageSource(src, crossOrigin) {
  if (typeof src !== 'string' || !src) throw new Error('Image source is empty');
  const isLocal = src.startsWith('blob:') || src.startsWith('data:');
  const attempt = async (target, corsMode) => {
    const img = new Image();
    if (corsMode) img.crossOrigin = corsMode;
    img.decoding = 'async';
    img.src = target;
    await img.decode();
    if (!img.naturalWidth || !img.naturalHeight) {
      throw new Error('Decoded image has zero dimensions');
    }
    return img;
  };
  const resolvedCors =
    crossOrigin ||
    (!isLocal && typeof location !== 'undefined' && new URL(src, location.href).origin !== location.origin
      ? 'anonymous'
      : '');
  try {
    return { img: await attempt(src, resolvedCors), revokeUrl: '' };
  } catch (err) {
    if (isLocal || typeof fetch !== 'function') throw err;
    const res = await fetch(src, { mode: 'cors' });
    if (!res.ok) throw err;
    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    try {
      return { img: await attempt(blobUrl, ''), revokeUrl: blobUrl };
    } catch (innerErr) {
      URL.revokeObjectURL(blobUrl);
      throw innerErr;
    }
  }
}

function extractDepthFromImage(img) {
  const natW = img.naturalWidth || img.width || 1;
  const natH = img.naturalHeight || img.height || 1;
  const dims = clampDimensions(natW, natH, MAX_DEPTH_DIMENSION, MAX_DEPTH_DIMENSION);
  const c = document.createElement('canvas');
  c.width = dims.width;
  c.height = dims.height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Unable to read depth map pixels');
  ctx.drawImage(img, 0, 0, dims.width, dims.height);
  const pixels = ctx.getImageData(0, 0, dims.width, dims.height).data;
  const values = new Float32Array(dims.width * dims.height);
  for (let i = 0, p = 0; i < values.length; i++, p += 4) {
    values[i] = (pixels[p] * 0.299 + pixels[p + 1] * 0.587 + pixels[p + 2] * 0.114) / 255;
  }
  c.width = 1;
  c.height = 1;
  return {
    width: dims.width,
    height: dims.height,
    values,
    rgba: packDepthRgba(values),
    source: 'depth-map',
  };
}

function buildAnalyticFallback(img) {
  let lumaGrid = null;
  try {
    const probe = document.createElement('canvas');
    probe.width = DEFAULT_DEPTH_W;
    probe.height = DEFAULT_DEPTH_H;
    const pctx = probe.getContext('2d', { willReadFrequently: true });
    if (pctx) {
      pctx.drawImage(img, 0, 0, DEFAULT_DEPTH_W, DEFAULT_DEPTH_H);
      const px = pctx.getImageData(0, 0, DEFAULT_DEPTH_W, DEFAULT_DEPTH_H).data;
      lumaGrid = new Float32Array(DEFAULT_DEPTH_W * DEFAULT_DEPTH_H);
      for (let i = 0; i < lumaGrid.length; i++) {
        const j = i * 4;
        const r = px[j] / 255;
        const g = px[j + 1] / 255;
        const b = px[j + 2] / 255;
        const warmth = clamp01(0.5 + (r - b) * 0.6);
        lumaGrid[i] = 0.7 * (0.2126 * r + 0.7152 * g + 0.0722 * b) + 0.3 * warmth;
      }
      smoothDepthField(lumaGrid, DEFAULT_DEPTH_W, DEFAULT_DEPTH_H, 4);
    }
    probe.width = 1;
    probe.height = 1;
  } catch {
    lumaGrid = null;
  }
  return createAnalyticPortraitDepth(DEFAULT_DEPTH_W, DEFAULT_DEPTH_H, lumaGrid);
}

const BaseHTMLElement = typeof HTMLElement !== 'undefined' ? HTMLElement : class {};

export class OpticalLensBlurElement extends BaseHTMLElement {
  static observedAttributes = [
    'src',
    'depth-src',
    'focus-x',
    'focus-y',
    'focus-depth',
    'aperture',
    'max-radius',
    'dof-slab',
    'highlight-boost',
    'split',
    'split-pos',
    'interactive',
    'disabled',
    'aspect',
    'show-reticle',
    'renderer-2d',
    'crossorigin',
    'alt',
  ];

  #stage = null;
  #canvas = null;
  #fallbackCanvas = null;
  #splitLine = null;
  #reticle = null;
  #renderer = null;
  #colorImg = null;
  #depthField = null;
  #hasCustomDepth = false;
  #loadedKey = '';
  #loadToken = 0;
  #reloadQueued = false;
  #focusX = DEFAULT_OPTICS.focusX;
  #focusY = DEFAULT_OPTICS.focusY;
  #focusDepth = DEFAULT_OPTICS.focusDepth;
  #manualFocusDepth = false;
  #pulseFlip = 0;
  #cachedRect = null;
  #activePointerId = null;
  #dragMoved = false;
  #pendingU = DEFAULT_OPTICS.focusX;
  #pendingV = DEFAULT_OPTICS.focusY;
  #dragRaf = 0;
  #drawRaf = 0;
  #needsDraw = false;
  #isVisible = true;
  #resizeObserver = null;
  #intersectionObserver = null;
  #boundStageEvents = false;
  #boundCanvas = null;
  #exporting = false;

  constructor() {
    super();
    if (typeof this.attachShadow !== 'function') return;
    const root = this.attachShadow({ mode: 'open', delegatesFocus: true });
    const sheet = getSharedSheet();
    if (sheet && 'adoptedStyleSheets' in root) {
      root.adoptedStyleSheets = [sheet];
    } else {
      const style = document.createElement('style');
      style.textContent = STYLES;
      root.append(style);
    }
    const tpl = getTemplate();
    if (tpl) root.append(tpl.content.cloneNode(true));
    this.#stage = root.querySelector('.stage');
    this.#canvas = root.querySelector('canvas.main-canvas');
    this.#splitLine = root.querySelector('.split-line');
    this.#reticle = root.querySelector('.reticle');
  }

  get src() { return this.getAttribute('src') ?? ''; }
  set src(val) {
    if (val) this.setAttribute('src', String(val));
    else this.removeAttribute('src');
  }

  get depthSrc() { return this.getAttribute('depth-src') ?? ''; }
  set depthSrc(val) {
    if (val) this.setAttribute('depth-src', String(val));
    else this.removeAttribute('depth-src');
  }

  get focusX() { return this.#focusX; }
  set focusX(val) {
    const next = clamp01(val);
    const formatted = next.toFixed(4);
    this.#focusX = next;
    if (this.getAttribute('focus-x') === formatted) {
      if (!this.#manualFocusDepth && this.#depthField) {
        this.#focusDepth = sampleDepthAt(this.#depthField, this.#focusX, this.#focusY);
      }
      this.#syncOverlays();
      this.#scheduleDraw();
    } else {
      this.setAttribute('focus-x', formatted);
    }
  }

  get focusY() { return this.#focusY; }
  set focusY(val) {
    const next = clamp01(val);
    const formatted = next.toFixed(4);
    this.#focusY = next;
    if (this.getAttribute('focus-y') === formatted) {
      if (!this.#manualFocusDepth && this.#depthField) {
        this.#focusDepth = sampleDepthAt(this.#depthField, this.#focusX, this.#focusY);
      }
      this.#syncOverlays();
      this.#scheduleDraw();
    } else {
      this.setAttribute('focus-y', formatted);
    }
  }

  get focusDepth() { return this.#focusDepth; }
  set focusDepth(val) {
    const next = clamp01(val);
    const formatted = next.toFixed(4);
    this.#focusDepth = next;
    this.#manualFocusDepth = true;
    if (this.getAttribute('focus-depth') === formatted) {
      this.#scheduleDraw();
    } else {
      this.setAttribute('focus-depth', formatted);
    }
  }

  get aperture() {
    const raw = this.getAttribute('aperture');
    const n = raw !== null ? Number(raw) : Number.NaN;
    return Number.isFinite(n) ? clamp(n, 1.2, 16.0) : DEFAULT_OPTICS.aperture;
  }
  set aperture(val) {
    this.setAttribute('aperture', clamp(val, 1.2, 16.0).toFixed(2));
  }

  get maxRadius() {
    return parseOptionalNumber(this.getAttribute('max-radius'), 0, 96);
  }
  set maxRadius(val) {
    if (val === null || val === undefined || val === '') this.removeAttribute('max-radius');
    else this.setAttribute('max-radius', String(clamp(val, 0, 96)));
  }

  get dofSlab() {
    return parseOptionalNumber(this.getAttribute('dof-slab'), 0.005, 0.45);
  }
  set dofSlab(val) {
    if (val === null || val === undefined || val === '') this.removeAttribute('dof-slab');
    else this.setAttribute('dof-slab', String(clamp(val, 0.005, 0.45)));
  }

  get highlightBoost() {
    const raw = this.getAttribute('highlight-boost');
    const n = raw !== null ? Number(raw) : Number.NaN;
    return Number.isFinite(n) ? clamp(n, 0, 2) : DEFAULT_OPTICS.highlightBoost;
  }
  set highlightBoost(val) {
    this.setAttribute('highlight-boost', clamp(val, 0, 2).toFixed(3));
  }

  get split() {
    return parseTruthyAttr(this.getAttribute('split'));
  }
  set split(on) {
    if (on) this.setAttribute('split', '');
    else this.removeAttribute('split');
  }

  get splitPos() {
    const raw = this.getAttribute('split-pos');
    const n = raw !== null ? Number(raw) : Number.NaN;
    return Number.isFinite(n) ? clamp(n, 0.05, 0.95) : DEFAULT_OPTICS.splitPos;
  }
  set splitPos(val) {
    this.setAttribute('split-pos', clamp(val, 0.05, 0.95).toFixed(4));
  }

  get interactive() {
    if (this.hasAttribute('disabled')) return false;
    const raw = this.getAttribute('interactive');
    if (raw === null) return true;
    const v = String(raw).trim().toLowerCase();
    return v !== 'false' && v !== '0';
  }
  set interactive(on) {
    if (on) this.removeAttribute('interactive');
    else this.setAttribute('interactive', 'false');
  }

  get aspect() { return this.getAttribute('aspect') ?? 'auto'; }
  set aspect(val) {
    if (val) this.setAttribute('aspect', String(val));
    else this.removeAttribute('aspect');
  }

  get showReticle() { return this.hasAttribute('show-reticle'); }
  set showReticle(on) { this.toggleAttribute('show-reticle', Boolean(on)); }

  get crossOrigin() { return this.getAttribute('crossorigin') ?? ''; }
  set crossOrigin(val) {
    if (val) this.setAttribute('crossorigin', String(val));
    else this.removeAttribute('crossorigin');
  }

  connectedCallback() {
    if (!this.#stage || !this.#canvas) return;
    if (this.hasAttribute('focus-x')) this.#focusX = clamp01(this.getAttribute('focus-x'));
    if (this.hasAttribute('focus-y')) this.#focusY = clamp01(this.getAttribute('focus-y'));
    if (this.hasAttribute('focus-depth')) {
      const fd = Number(this.getAttribute('focus-depth'));
      if (Number.isFinite(fd)) {
        this.#focusDepth = clamp01(fd);
        this.#manualFocusDepth = true;
      }
    }

    if (!this.#renderer) {
      this.#renderer = new OpticalLensBlurRenderer(this.#canvas, {
        prefer2d: this.hasAttribute('renderer-2d'),
      });
    }
    this.#syncAria();
    this.#syncAspect();
    this.#syncOverlays();
    this.#attachObservers();
    this.#attachInteractionListeners();

    const desiredKey = `${this.src}\n${this.depthSrc}\n${this.crossOrigin}`;
    if (this.src && (!this.#colorImg || this.#loadedKey !== desiredKey)) {
      this.#scheduleReload();
    } else if (this.#colorImg && this.#depthField) {
      this.#uploadTextures();
      this.#renderNow();
    }
  }

  disconnectedCallback() {
    this.#cancelRafs();
    this.#activePointerId = null;
    this.#dragMoved = false;
    this.#cachedRect = null;
    this.#resizeObserver?.disconnect();
    this.#resizeObserver = null;
    this.#intersectionObserver?.disconnect();
    this.#intersectionObserver = null;
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.#onVisibilityChange);
    }
    if (this.#fallbackCanvas) {
      this.#fallbackCanvas.remove();
      this.#fallbackCanvas = null;
      if (this.#canvas) this.#canvas.hidden = false;
    }
    if (this.#renderer) {
      this.#renderer.dispose();
      this.#renderer = null;
    }
  }

  attributeChangedCallback(name, oldVal, newVal) {
    if (oldVal === newVal) return;
    if (name === 'alt') {
      this.#syncAria();
      return;
    }
    if (name === 'aspect') {
      this.#syncAspect();
      this.#scheduleDraw();
      return;
    }
    if (name === 'focus-x') {
      this.#focusX = newVal !== null ? clamp01(newVal) : DEFAULT_OPTICS.focusX;
      if (!this.#manualFocusDepth && this.#depthField) {
        this.#focusDepth = sampleDepthAt(this.#depthField, this.#focusX, this.#focusY);
      }
      this.#syncOverlays();
      this.#scheduleDraw();
      return;
    }
    if (name === 'focus-y') {
      this.#focusY = newVal !== null ? clamp01(newVal) : DEFAULT_OPTICS.focusY;
      if (!this.#manualFocusDepth && this.#depthField) {
        this.#focusDepth = sampleDepthAt(this.#depthField, this.#focusX, this.#focusY);
      }
      this.#syncOverlays();
      this.#scheduleDraw();
      return;
    }
    if (name === 'focus-depth') {
      if (newVal !== null && newVal !== '' && Number.isFinite(Number(newVal))) {
        this.#focusDepth = clamp01(newVal);
        this.#manualFocusDepth = true;
      } else {
        this.#manualFocusDepth = false;
        if (this.#depthField) {
          this.#focusDepth = sampleDepthAt(this.#depthField, this.#focusX, this.#focusY);
        }
      }
      this.#scheduleDraw();
      return;
    }
    if (
      name === 'aperture' ||
      name === 'max-radius' ||
      name === 'dof-slab' ||
      name === 'highlight-boost' ||
      name === 'split' ||
      name === 'split-pos' ||
      name === 'show-reticle'
    ) {
      this.#syncOverlays();
      this.#scheduleDraw();
      return;
    }
    if (name === 'interactive' || name === 'disabled') {
      this.#syncAria();
      if (!this.interactive) this.#activePointerId = null;
      return;
    }
    if (name === 'renderer-2d' && this.isConnected && this.#stage && this.#canvas) {
      if (this.#fallbackCanvas) {
        this.#fallbackCanvas.remove();
        this.#fallbackCanvas = null;
      }
      this.#renderer?.dispose();
      const freshCanvas = document.createElement('canvas');
      freshCanvas.className = 'main-canvas';
      freshCanvas.setAttribute('part', 'canvas');
      this.#canvas.replaceWith(freshCanvas);
      this.#canvas = freshCanvas;
      this.#bindCanvasEvents(freshCanvas);
      this.#renderer = new OpticalLensBlurRenderer(freshCanvas, {
        prefer2d: this.hasAttribute('renderer-2d'),
      });
      this.#uploadTextures();
      this.#refreshCachedRect();
      this.#renderNow();
      return;
    }
    if (name === 'src' || name === 'crossorigin') {
      this.#colorImg = null;
      this.#loadedKey = '';
    }
    if (name === 'depth-src') {
      if (newVal) {
        this.#hasCustomDepth = false;
        this.#depthField = null;
      } else if (!this.#hasCustomDepth) {
        this.#depthField = null;
      }
      this.#loadedKey = '';
    }
    if (name === 'src' || name === 'depth-src' || name === 'crossorigin') {
      if (!this.src) {
        this.#loadToken++;
      } else if (this.isConnected) {
        this.#scheduleReload();
      }
    }
  }

  setFocusPoint(u, v) {
    return this.#applyFocusPoint(u, v, 'api', true, true);
  }

  setDepthData(values, width, height, options = {}) {
    const maxDim = clamp(options.maxDimension ?? MAX_DEPTH_DIMENSION, 8, MAX_DEPTH_DIMENSION);
    const field = downsampleDepthField(values, width, height, maxDim);
    if (options.regularize) {
      dilateDepthField(field.values, field.width, field.height, 1);
      smoothDepthField(field.values, field.width, field.height, 2);
      field.rgba = packDepthRgba(field.values);
    }
    this.#depthField = field;
    this.#hasCustomDepth = true;
    if (!this.#manualFocusDepth) {
      this.#focusDepth = sampleDepthAt(field, this.#focusX, this.#focusY);
    }
    if (this.#renderer) {
      this.#renderer.uploadDepth(field);
      this.#renderNow();
    }
  }

  clearDepthData() {
    this.#hasCustomDepth = false;
    this.#loadedKey = '';
    if (!this.#colorImg) {
      this.#depthField = null;
      return;
    }
    this.#depthField = buildAnalyticFallback(this.#colorImg);
    if (!this.#manualFocusDepth) {
      this.#focusDepth = sampleDepthAt(this.#depthField, this.#focusX, this.#focusY);
    }
    if (this.#renderer) {
      this.#renderer.uploadDepth(this.#depthField);
      this.#renderNow();
    }
  }

  getDepthDataUrl() {
    if (!this.#depthField || typeof document === 'undefined') return '';
    const { width, height, rgba } = this.#depthField;
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    const ctx = c.getContext('2d');
    if (!ctx) return '';
    const imgData = ctx.createImageData(width, height);
    imgData.data.set(rgba);
    ctx.putImageData(imgData, 0, 0);
    const url = c.toDataURL('image/png');
    c.width = 1;
    c.height = 1;
    return url;
  }

  async exportBlob(type = 'image/png', quality = 0.92) {
    if (!this.#colorImg || !this.#depthField || !this.#renderer) {
      throw new Error('Cannot export before an image has finished loading');
    }
    if (this.#exporting) {
      throw new Error('An export is already in progress');
    }
    this.#exporting = true;
    const cap = this.#renderer.maxTextureSize || MAX_EXPORT_DIMENSION;
    const natW = Math.max(1, this.#colorImg.naturalWidth || this.#colorImg.width);
    const natH = Math.max(1, this.#colorImg.naturalHeight || this.#colorImg.height);
    const exportDims = clampDimensions(natW, natH, cap, MAX_EXPORT_DIMENSION);
    const targetCanvas = this.#getActiveCanvas();

    try {
      this.#renderFrame(exportDims.width, exportDims.height, {
        split: false,
        isExport: true,
      });
      const blob = await new Promise((resolve, reject) => {
        if (!targetCanvas || typeof targetCanvas.toBlob !== 'function') {
          reject(new Error('Canvas export is unavailable'));
          return;
        }
        targetCanvas.toBlob(
          (result) => (result ? resolve(result) : reject(new Error('Failed to encode image blob'))),
          type,
          quality,
        );
      });
      return blob;
    } finally {
      this.#exporting = false;
      if (this.isConnected && this.#colorImg && this.#depthField) {
        const [pw, ph] = this.#computePreviewDims();
        this.#needsDraw = false;
        this.#renderFrame(pw, ph);
      }
    }
  }

  getState() {
    const [pw, ph] = this.#computePreviewDims();
    const optics = computeOpticalParams({
      aperture: this.aperture,
      shortSidePx: Math.min(pw || 800, ph || 800),
      maxRadius: this.maxRadius,
      dofSlab: this.dofSlab,
    });
    const isLost = Boolean(this.#renderer?.contextLost);
    return {
      renderer: isLost ? '2d' : this.#renderer?.mode || 'none',
      webglVersion: isLost ? 0 : this.#renderer?.webglVersion || 0,
      contextLost: isLost,
      focusX: this.#focusX,
      focusY: this.#focusY,
      focusDepth: this.#focusDepth,
      aperture: this.aperture,
      maxRadius: this.maxRadius,
      maxRadiusPx: optics.maxRadiusPx,
      dofSlab: optics.dofSlab,
      dofSlabOverride: this.dofSlab,
      highlightBoost: this.highlightBoost,
      split: this.split,
      splitPos: this.splitPos,
      interactive: this.interactive,
      hasImage: Boolean(this.#colorImg),
      hasDepthMap: this.#depthField?.source === 'depth-map',
      depthMode: this.#depthField?.source || 'analytic-fallback',
      previewWidth: pw,
      previewHeight: ph,
      naturalWidth: this.#colorImg?.naturalWidth || 0,
      naturalHeight: this.#colorImg?.naturalHeight || 0,
      depthWidth: this.#depthField?.width || 0,
      depthHeight: this.#depthField?.height || 0,
      offscreenPaused: !this.#isVisible || (typeof document !== 'undefined' && document.hidden),
      rafActive: Boolean(this.#dragRaf || this.#drawRaf),
    };
  }

  #getActiveCanvas() {
    return this.#fallbackCanvas || this.#canvas;
  }

  #computePreviewDims() {
    if (!this.#colorImg) return [0, 0];
    const dims = clampDimensions(
      this.#colorImg.naturalWidth || this.#colorImg.width,
      this.#colorImg.naturalHeight || this.#colorImg.height,
      MAX_PREVIEW_DIMENSION,
      MAX_PREVIEW_DIMENSION,
    );
    return [dims.width, dims.height];
  }

  #refreshCachedRect() {
    const target = this.#getActiveCanvas();
    if (!target) return null;
    const rect = target.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.#cachedRect = rect;
    }
    return this.#cachedRect;
  }

  #syncAria() {
    if (!this.#stage) return;
    const alt = this.getAttribute('alt');
    this.#stage.setAttribute(
      'aria-label',
      alt || 'Interactive optical lens blur photo. Tap, drag, or use arrow keys to refocus.',
    );
    this.#stage.setAttribute('tabindex', this.interactive ? '0' : '-1');
  }

  #syncAspect() {
    const ratio = resolveAspectRatio(
      this.aspect,
      this.#colorImg?.naturalWidth || 0,
      this.#colorImg?.naturalHeight || 0,
    );
    this.style.setProperty('--olb-aspect', String(ratio));
  }

  #syncOverlays() {
    this.style.setProperty('--olb-fx', `${(this.#focusX * 100).toFixed(2)}%`);
    this.style.setProperty('--olb-fy', `${(this.#focusY * 100).toFixed(2)}%`);
    this.style.setProperty('--olb-split', `${(this.splitPos * 100).toFixed(2)}%`);
    if (this.#splitLine) {
      this.#splitLine.hidden = !this.split;
    }
  }

  #applyFocusPoint(u, v, source, pulse, immediate) {
    this.#focusX = clamp01(u);
    this.#focusY = clamp01(v);
    this.#manualFocusDepth = false;
    if (this.#depthField) {
      this.#focusDepth = sampleDepthAt(this.#depthField, this.#focusX, this.#focusY);
    }
    if (pulse && this.#reticle) {
      this.#pulseFlip = this.#pulseFlip === 1 ? 2 : 1;
      this.#reticle.dataset.pulse = String(this.#pulseFlip);
    }
    this.#syncOverlays();
    if (immediate) this.#renderNow();
    else this.#scheduleDraw();

    const [pw, ph] = this.#computePreviewDims();
    const optics = computeOpticalParams({
      aperture: this.aperture,
      shortSidePx: Math.min(pw || 800, ph || 800),
      maxRadius: this.maxRadius,
      dofSlab: this.dofSlab,
    });
    this.dispatchEvent(
      new CustomEvent('focuschange', {
        bubbles: true,
        composed: true,
        detail: {
          focusX: this.#focusX,
          focusY: this.#focusY,
          focusDepth: this.#focusDepth,
          aperture: this.aperture,
          maxRadiusPx: optics.maxRadiusPx,
          dofSlab: optics.dofSlab,
          depthMode: this.#depthField?.source || 'analytic-fallback',
          source,
        },
      }),
    );
    return {
      focusX: this.#focusX,
      focusY: this.#focusY,
      focusDepth: this.#focusDepth,
    };
  }

  #uploadTextures() {
    if (!this.#renderer || this.#renderer.contextLost || !this.#colorImg || !this.#depthField) return;
    const [pw, ph] = this.#computePreviewDims();
    this.#renderer.uploadColor(this.#colorImg, pw, ph);
    this.#renderer.uploadDepth(this.#depthField);
  }

  #renderFrame(width, height, overrides = {}) {
    if (!this.#colorImg || !this.#depthField) return;
    const frameParams = {
      width,
      height,
      colorSource: this.#colorImg,
      depth: this.#depthField,
      focusX: this.#focusX,
      focusY: this.#focusY,
      focusDepth: this.#focusDepth,
      aperture: this.aperture,
      maxRadius: this.maxRadius,
      dofSlab: this.dofSlab,
      highlightBoost: this.highlightBoost,
      split: overrides.split ?? this.split,
      splitPos: this.splitPos,
      isExport: Boolean(overrides.isExport),
    };
    if (this.#fallbackCanvas) {
      render2dLayeredBlur(this.#fallbackCanvas, frameParams);
      return;
    }
    this.#renderer?.render(frameParams);
  }

  #renderNow() {
    if (!this.#colorImg || !this.#depthField) return;
    const hidden = typeof document !== 'undefined' && document.hidden;
    if (!this.isConnected || !this.#isVisible || hidden) {
      this.#needsDraw = true;
      return;
    }
    const [pw, ph] = this.#computePreviewDims();
    this.#needsDraw = false;
    this.#renderFrame(pw, ph);
  }

  #scheduleDraw() {
    if (!this.isConnected || !this.#colorImg || !this.#depthField) return;
    const hidden = typeof document !== 'undefined' && document.hidden;
    if (!this.#isVisible || hidden) {
      this.#needsDraw = true;
      return;
    }
    if (this.#drawRaf || typeof requestAnimationFrame !== 'function') {
      if (typeof requestAnimationFrame !== 'function') this.#renderNow();
      return;
    }
    this.#drawRaf = requestAnimationFrame(() => {
      this.#drawRaf = 0;
      this.#renderNow();
    });
  }

  #cancelRafs() {
    if (typeof cancelAnimationFrame === 'function') {
      if (this.#dragRaf) cancelAnimationFrame(this.#dragRaf);
      if (this.#drawRaf) cancelAnimationFrame(this.#drawRaf);
    }
    this.#dragRaf = 0;
    this.#drawRaf = 0;
  }

  #scheduleReload() {
    ++this.#loadToken;
    if (this.#reloadQueued) return;
    this.#reloadQueued = true;
    queueMicrotask(() => {
      this.#reloadQueued = false;
      if (this.isConnected && this.#renderer) {
        void this.#reloadAssets();
      }
    });
  }

  async #reloadAssets() {
    if (!this.#renderer || !this.src) return;
    const reqSrc = this.src;
    const reqDepth = this.depthSrc;
    const reqCors = this.crossOrigin;
    const token = ++this.#loadToken;
    let colorRevoke = '';
    let depthRevoke = '';

    try {
      const colorPromise = loadImageSource(reqSrc, reqCors);
      const depthPromise = reqDepth
        ? loadImageSource(reqDepth, reqCors).catch(() => null)
        : Promise.resolve(null);
      const [colorRes, depthRes] = await Promise.all([colorPromise, depthPromise]);
      colorRevoke = colorRes.revokeUrl;
      depthRevoke = depthRes?.revokeUrl || '';

      if (token !== this.#loadToken || !this.isConnected || !this.#renderer) {
        if (colorRevoke) URL.revokeObjectURL(colorRevoke);
        if (depthRevoke) URL.revokeObjectURL(depthRevoke);
        return;
      }

      this.#colorImg = colorRes.img;
      if (reqDepth && depthRes?.img) {
        try {
          this.#depthField = extractDepthFromImage(depthRes.img);
          this.#hasCustomDepth = false;
        } catch {
          if (!this.#hasCustomDepth || !this.#depthField) {
            this.#depthField = buildAnalyticFallback(colorRes.img);
          }
        }
      } else if (!this.#hasCustomDepth || !this.#depthField) {
        this.#depthField = buildAnalyticFallback(colorRes.img);
      }

      if (!this.#manualFocusDepth) {
        this.#focusDepth = sampleDepthAt(this.#depthField, this.#focusX, this.#focusY);
      }

      this.#uploadTextures();
      this.#loadedKey = `${reqSrc}\n${reqDepth}\n${reqCors}`;
      if (colorRevoke) URL.revokeObjectURL(colorRevoke);
      if (depthRevoke) URL.revokeObjectURL(depthRevoke);

      this.#syncAspect();
      this.#syncOverlays();
      this.#refreshCachedRect();
      this.#renderNow();

      const [pw, ph] = this.#computePreviewDims();
      this.dispatchEvent(
        new CustomEvent('lens-blur-ready', {
          bubbles: true,
          composed: true,
          detail: {
            renderer: this.#renderer.contextLost ? '2d' : this.#renderer.mode,
            webglVersion: this.#renderer.contextLost ? 0 : this.#renderer.webglVersion,
            width: pw,
            height: ph,
            naturalWidth: this.#colorImg.naturalWidth,
            naturalHeight: this.#colorImg.naturalHeight,
            depthWidth: this.#depthField.width,
            depthHeight: this.#depthField.height,
            depthMode: this.#depthField.source,
          },
        }),
      );
    } catch (err) {
      if (colorRevoke) URL.revokeObjectURL(colorRevoke);
      if (depthRevoke) URL.revokeObjectURL(depthRevoke);
      if (token !== this.#loadToken) return;
      this.dispatchEvent(
        new CustomEvent('lens-blur-error', {
          bubbles: true,
          composed: true,
          detail: { message: err instanceof Error ? err.message : 'Failed to load lens-blur image assets' },
        }),
      );
    }
  }

  #onVisibilityChange = () => {
    if (typeof document === 'undefined') return;
    if (document.hidden) {
      this.#cancelRafs();
      this.#needsDraw = true;
    } else if (this.#isVisible && this.#needsDraw) {
      this.#renderNow();
    }
  };

  #attachObservers() {
    if (typeof ResizeObserver !== 'undefined' && !this.#resizeObserver && this.#stage) {
      this.#resizeObserver = new ResizeObserver(() => {
        this.#refreshCachedRect();
      });
      this.#resizeObserver.observe(this.#stage);
    }
    if (typeof IntersectionObserver !== 'undefined' && !this.#intersectionObserver) {
      this.#intersectionObserver = new IntersectionObserver((entries) => {
        const entry = entries[0];
        this.#isVisible = entry ? entry.isIntersecting : true;
        if (!this.#isVisible) {
          this.#cancelRafs();
          this.#needsDraw = true;
        } else if (this.#needsDraw) {
          this.#renderNow();
        }
      });
      this.#intersectionObserver.observe(this);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.#onVisibilityChange);
      document.addEventListener('visibilitychange', this.#onVisibilityChange);
    }
  }

  #bindCanvasEvents(canvas) {
    if (this.#boundCanvas === canvas) return;
    this.#boundCanvas = canvas;

    canvas.addEventListener('webglcontextlost', (ev) => {
      ev.preventDefault();
      this.#cancelRafs();
      this.#renderer?.markContextLost();
      if (!this.#fallbackCanvas && this.#stage) {
        const replacement = document.createElement('canvas');
        replacement.className = 'fallback-canvas';
        replacement.setAttribute('part', 'canvas');
        canvas.hidden = true;
        this.#stage.insertBefore(replacement, canvas);
        this.#fallbackCanvas = replacement;
      }
      this.#refreshCachedRect();
      this.#renderNow();
      this.dispatchEvent(new CustomEvent('lens-blur-context-lost', { bubbles: true, composed: true }));
    });

    canvas.addEventListener('webglcontextrestored', () => {
      if (this.#fallbackCanvas) {
        this.#fallbackCanvas.remove();
        this.#fallbackCanvas = null;
      }
      canvas.hidden = false;
      if (this.#renderer) {
        this.#renderer.init();
        this.#uploadTextures();
      }
      this.#refreshCachedRect();
      this.#renderNow();
      this.dispatchEvent(new CustomEvent('lens-blur-context-restored', { bubbles: true, composed: true }));
    });
  }

  #attachInteractionListeners() {
    if (this.#canvas) this.#bindCanvasEvents(this.#canvas);
    if (this.#boundStageEvents || !this.#stage) return;
    this.#boundStageEvents = true;
    const stage = this.#stage;

    const coordsFromCachedRect = (clientX, clientY) => {
      const rect = this.#cachedRect;
      if (!rect || rect.width <= 0 || rect.height <= 0) return null;
      return {
        u: clamp01((clientX - rect.left) / rect.width),
        v: clamp01((clientY - rect.top) / rect.height),
      };
    };

    stage.addEventListener('pointerdown', (ev) => {
      if (!this.interactive || !this.#colorImg || !this.#depthField || this.#exporting) return;
      if (!ev.isPrimary || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
      if (this.#dragRaf && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(this.#dragRaf);
        this.#dragRaf = 0;
      }
      const rect = this.#refreshCachedRect();
      if (!rect) return;
      const pt = coordsFromCachedRect(ev.clientX, ev.clientY);
      if (!pt) return;
      this.#activePointerId = ev.pointerId;
      this.#dragMoved = false;
      this.#pendingU = pt.u;
      this.#pendingV = pt.v;
      stage.dataset.focused = '1';
      try {
        stage.setPointerCapture?.(ev.pointerId);
      } catch {
        // Synthetic pointer events may decline capture safely.
      }
      this.#applyFocusPoint(pt.u, pt.v, 'pointer', true, true);
    });

    stage.addEventListener('pointermove', (ev) => {
      if (this.#activePointerId !== ev.pointerId || !this.interactive || this.#exporting) return;
      const pt = coordsFromCachedRect(ev.clientX, ev.clientY);
      if (!pt) return;
      this.#dragMoved = true;
      this.#pendingU = pt.u;
      this.#pendingV = pt.v;
      if (!this.#dragRaf && typeof requestAnimationFrame === 'function') {
        this.#dragRaf = requestAnimationFrame(() => {
          this.#dragRaf = 0;
          if (!this.#colorImg || !this.#depthField || this.#exporting) return;
          this.#applyFocusPoint(this.#pendingU, this.#pendingV, 'drag', false, true);
        });
      }
    });

    const endDrag = (ev) => {
      if (this.#activePointerId === null) return;
      if (ev && ev.pointerId !== this.#activePointerId) return;
      if (this.#dragRaf && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(this.#dragRaf);
        this.#dragRaf = 0;
      }
      if (ev && this.#dragMoved) {
        const pt = coordsFromCachedRect(ev.clientX, ev.clientY);
        if (pt) {
          this.#pendingU = pt.u;
          this.#pendingV = pt.v;
        }
        if (this.#colorImg && this.#depthField && !this.#exporting) {
          this.#applyFocusPoint(this.#pendingU, this.#pendingV, 'drag', true, true);
        }
      }
      this.#activePointerId = null;
      this.#dragMoved = false;
      delete stage.dataset.focused;
      try {
        if (ev && stage.hasPointerCapture?.(ev.pointerId)) {
          stage.releasePointerCapture(ev.pointerId);
        }
      } catch {
        // Capture may already have been released.
      }
    };

    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', endDrag);
    stage.addEventListener('lostpointercapture', () => endDrag());

    stage.addEventListener('keydown', (ev) => {
      if (!this.interactive || !this.#colorImg || !this.#depthField || this.#exporting) return;
      const step = 0.06;
      let nextU = this.#focusX;
      let nextV = this.#focusY;
      if (ev.key === 'ArrowLeft') nextU -= step;
      else if (ev.key === 'ArrowRight') nextU += step;
      else if (ev.key === 'ArrowUp') nextV -= step;
      else if (ev.key === 'ArrowDown') nextV += step;
      else if (ev.key === 'Home') {
        nextU = DEFAULT_OPTICS.focusX;
        nextV = DEFAULT_OPTICS.focusY;
      } else {
        return;
      }
      ev.preventDefault();
      this.#applyFocusPoint(nextU, nextV, 'keyboard', true, true);
    });
  }
}

export function registerOpticalLensBlur(tagName = 'optical-lens-blur') {
  if (typeof customElements === 'undefined') return false;
  if (!customElements.get(tagName)) {
    customElements.define(tagName, OpticalLensBlurElement);
    return true;
  }
  return false;
}

if (typeof customElements !== 'undefined') {
  registerOpticalLensBlur('optical-lens-blur');
}
