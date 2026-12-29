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
