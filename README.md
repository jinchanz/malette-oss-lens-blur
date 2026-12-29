# `<optical-lens-blur>`

A **zero-dependency, MIT-licensed, <15 KB gzipped** **WebGL1 dual-pass** Custom Element (`<optical-lens-blur>`) for shallow depth-of-field bokeh, linear `gamma 2.2` specular highlight disc expansion, translucent foreground occluder feathering, and `60fps` touch drag-to-refocus — running **Airplane Mode offline** with **no cloud upload**.

- **WebGL1 dual-pass optical pipeline & zero runtime dependencies** — Pass 1 runs a depth-gated 24-tap linear pre-filter with `highlight-boost` specular expansion; Pass 2 runs a 64-tap golden-angle Vogel spiral separating the far/focal plane from a translucent near-field occluder layer. Automatic Canvas 2D layered blur fallback if WebGL is unavailable or context is lost.
- **Eliminates foreground "sticker halo" artifacts** — defocused near-field objects scatter smoothly outward over sharp mid-ground or background planes instead of getting trapped behind an inner gray border.
- **Zero-reflow `60fps` touch & pointer drag refocus** — caches element geometry in `ResizeObserver` / `pointerdown` (`0` `getBoundingClientRect()` calls during `pointermove`), coalesces updates inside `requestAnimationFrame`, and locks `touch-action: none` strictly on the interactive `<canvas>` (no page scroll trap).
- **100% private, Airplane Mode offline (`no cloud upload`)** — all depth lookup, optical blur passes, and full-resolution `exportBlob()` PNG rendering execute locally on the device.
- **Power- & VRAM-conscious** — `IntersectionObserver` + `document.visibilitychange` halt offscreen redraws (`0` background draws), input depth grids are clamped to `<= 512 px`, previews cap at `<= 1600 px`, exports cap at `min(MAX_TEXTURE_SIZE, 4096 px)` with immediate preview FBO restoration, and `disconnectedCallback` frees every framebuffer, texture, buffer, and program.

> **Want automatic client-side neural depth estimation with zero precomputed depth map?**  
> Try the free, no-sign-up browser studio (runs locally on your device, no cloud upload) at **[malette.app/lens-blur/](https://malette.app/lens-blur/)**.  
> Explore our sister zero-dependency MIT Web Components:
> - **`<relight-portrait>`** — WebGL 2.5D depth-to-normal portrait relighting & Kelvin color temperature (**[malette.app/relight/](https://malette.app/relight/)**)
> - **`<depth-parallax-photo>`** — WebGL 3D depth-map camera parallax with gyro & pointer damping (**[malette.app/3d-photo/](https://malette.app/3d-photo/)**)

## Why Dual-Pass WebGL1 vs. CSS, Single-Pass Blur, or Three.js?

| Approach | Bundle Size (gzip) | Foreground Edge Artifact | Point-Light Specular Bokeh | Mobile Drag & Fallback |
| :--- | :--- | :--- | :--- | :--- |
| **CSS `backdrop-filter: blur()` / `filter: blur()`** | `0 KB` | Uniform or CSS-masked blur; no depth-aware occlusion — sharp subjects bleed opaque gray halos into blurred areas | Washes out highlights into flat gray smudges (computed in nonlinear sRGB) | No focus-depth picking; no optical disc control |
| **Single-Pass Depth Gaussian Blur** | `~2–6 KB` | Prominent inner gray "sticker halo" around defocused foreground subjects; sharp foreground leaks onto blurred background | Polka-dot stippling and collapsed dim discs at wide apertures | Usually misses near-field dilation and linear-space math |
| **Three.js `BokehPass` / `postprocessing`** | `~150–250 KB+` | Strong CoC quality only with full scene depth buffer & multi-render-target setup | High quality, but heavy parse/init overhead for a single photo widget | Requires manual touch-action, reflow caching, and 2D fallback |
| **`<optical-lens-blur>` (Dual-Pass WebGL1)** | **`14.5 KB` gzip (`55.7 KB` raw min)** | **Separated near-field occluder layer** feathers foreground softly outward with **zero inner gray halo** | **Linear `gamma 2.2` 24-tap pre-filter + 64-tap Vogel spiral** rim-boosted specular discs | Built-in `60fps` `rAF` drag (`0` `pointermove` reflow), `IntersectionObserver` sleep, & Canvas 2D fallback |

## Quick Start

### 1. HTML + ES Module

```html
<script type="module" src="./dist/optical-lens-blur.min.js"></script>

<optical-lens-blur
  src="./portrait.jpg"
  depth-src="./portrait-depth.png"
  focus-x="0.52"
  focus-y="0.37"
  aperture="1.8"
  highlight-boost="0.75"
  aspect="4:5"
  show-reticle
  alt="Portrait with interactive optical bokeh"
></optical-lens-blur>
```

### 2. JavaScript / TypeScript API

```js
import 'optical-lens-blur';

const el = document.querySelector('optical-lens-blur');

el.addEventListener('focuschange', (ev) => {
  const { focusX, focusY, focusDepth, source } = ev.detail;
  console.log({ focusX, focusY, focusDepth, source });
});

// Pull focus programmatically to distant background lights
el.setFocusPoint(0.18, 0.22);

// Feed a raw Float32Array depth map (0 = far, 1 = near, clamped <= 512 px)
el.setDepthData(depthValues, 160, 200, { regularize: true });

// Export clean, unsplit full-resolution PNG blob (restores preview FBO immediately)
const blob = await el.exportBlob('image/png');
```

## Attributes & Properties

| Attribute | Property | Default | Description |
| :--- | :--- | :--- | :--- |
| `src` | `src` | `""` | Source image URL, blob URL, or data URL (preview clamped `<= 1600 px`, export `<= min(MAX_TEXTURE_SIZE, 4096 px)`). |
| `depth-src` | `depthSrc` | `""` | Optional grayscale depth map (`white` = near, `black` = far, clamped `<= 512 px`). Automatically falls back to an analytic radial/portrait field when omitted or unavailable. |
| `focus-x` | `focusX` | `0.5` | Horizontal focus point (`0`–`1`). |
| `focus-y` | `focusY` | `0.38` | Vertical focus point (`0`–`1`). |
| `focus-depth` | `focusDepth` | auto-sampled | Explicit depth-plane lock (`0` far to `1` near). Calling `setFocusPoint(u, v)` or dragging unlocks and re-samples from depth map. |
| `aperture` | `aperture` | `2.0` | Virtual lens f-stop (`1.2` shallowest bokeh to `16` deep focus). |
| `max-radius` | `maxRadius` | derived | Optional explicit max bokeh radius override in pixels (`0`–`96`). |
| `dof-slab` | `dofSlab` | derived | Optional explicit sharp depth-of-field slab half-width override (`0.005`–`0.45`). |
| `highlight-boost` | `highlightBoost` | `0.45` | Specular point-light bokeh disc expansion gain (`0`–`2`). |
| `split` | `split` | `false` | Boolean attribute toggling side-by-side original vs. bokeh comparison. |
| `split-pos` | `splitPos` | `0.5` | Horizontal split divider position (`0.05`–`0.95`). |
| `interactive` | `interactive` | `true` | Set `interactive="false"` (or `disabled`) to lock focus and restore `touch-action: auto` for passive cards. |
| `aspect` | `aspect` | `"auto"` | Container aspect ratio (`"4:5"`, `"16:10"`, `"1:1"`, or `"auto"` from natural dimensions). |
| `show-reticle` | `showReticle` | `false` | Keeps the focus reticle visible between drags. |
| `renderer-2d` | — | `false` | Forces Canvas 2D layered blur fallback (useful for QA or low-GPU environments). |
| `crossorigin` | `crossOrigin` | `""` | CORS mode for remote image assets (`"anonymous"` or `"use-credentials"`). |
| `alt` | — | — | Accessible label applied to the interactive shadow stage. |

## Methods, Events & Styling Hooks

- `setFocusPoint(u, v)` — Moves focus, re-samples depth, renders, and dispatches `focuschange`. Returns `{ focusX, focusY, focusDepth }`.
- `exportBlob(type = 'image/png', quality = 0.92)` — Renders an unsplit export frame, encodes a `Blob`, and restores preview dimensions/FBO in `finally`.
- `setDepthData(values, width, height, options?)` — Uploads a raw `Float32Array` depth grid (clamped `<= 512 px`; supports `{ regularize: true }`).
- `clearDepthData()` — Switches back to the built-in smooth analytic portrait depth field.
- `getDepthDataUrl()` — Returns the active depth map as a `data:image/png` URL for debugging.
- `getState()` — Returns `{ renderer, webglVersion, contextLost, focusX, focusY, focusDepth, aperture, maxRadius, maxRadiusPx, dofSlab, dofSlabOverride, highlightBoost, split, splitPos, interactive, hasImage, hasDepthMap, depthMode, previewWidth, previewHeight, naturalWidth, naturalHeight, depthWidth, depthHeight, offscreenPaused, rafActive }`.
- **Events**: `focuschange`, `lens-blur-ready`, `lens-blur-error`, `lens-blur-context-lost`, `lens-blur-context-restored`.

```css
optical-lens-blur {
  max-width: 440px;
  --olb-radius: 12px;
  --olb-bg: #0c0d10;
  --olb-reticle-color: #f6c453;
  --olb-focus-color: #f6c453;
}

optical-lens-blur::part(reticle) {
  border-width: 2px;
}
```

## Free Client-Side Companion Tools

| Free Browser Tool | URL | What It Runs Locally (No Cloud Upload) |
| :--- | :--- | :--- |
| **Optical Lens Blur (Neural Depth)** | **[malette.app/lens-blur/](https://malette.app/lens-blur/)** | Automatic client-side monocular depth estimation + dual-pass bokeh + full-resolution lossless PNG export (no sign-up). |
| **3D Portrait Relighting** | **[malette.app/relight/](https://malette.app/relight/)** | Client-side 2.5D surface normal reconstruction & interactive 3D studio light rig. |
| **3D Photo Depth Parallax** | **[malette.app/3d-photo/](https://malette.app/3d-photo/)** | Interactive 3D camera parallax & `9:16` vertical loop export. |

## Local Build, Tests & Offline Demo

```bash
npm run build         # Bundles dist/optical-lens-blur.min.js and enforces <15 KB gzip limit
npm test              # Runs Node unit, CoC optical math, bundle budget & repo hygiene tests
npm run test:browser  # Runs offline Playwright checks across 1440x900 & 390x844 light/dark
npm run demo          # Serves the offline interactive demo at http://127.0.0.1:4176/demo/
```

## License

MIT — see [LICENSE](./LICENSE).
