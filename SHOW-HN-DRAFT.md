# Show HN Draft

## Title Options

1. `Show HN: <optical-lens-blur> – Zero-dependency <15KB WebGL1 dual-pass bokeh element`
2. `Show HN: A zero-dependency MIT Web Component for optical bokeh without foreground halos`

## Post Body

Hey HN,

Most browser depth-of-field widgets look fine until you put an out-of-focus object in front of a sharp subject or shoot bright night streetlamps. A single-pass gather blur in sRGB space tends to produce two giveaways immediately: a gray "sticker halo" trapped inside the defocused foreground silhouette, and dim polka-dot stippling on point highlights.

I pulled the dual-pass WebGL1 optical bokeh pipeline behind https://malette.app/lens-blur/ into a standalone, zero-dependency, MIT-licensed Custom Element (`<optical-lens-blur>`, ~14.3 KB gzipped minified) that drops straight into plain HTML:

```html
<script type="module" src="./dist/optical-lens-blur.min.js"></script>
<optical-lens-blur
  src="night-portrait.jpg"
  depth-src="night-portrait-depth.png"
  focus-x="0.52"
  focus-y="0.37"
  aperture="1.8"
  highlight-boost="0.75"
  show-reticle
></optical-lens-blur>
```

The four implementation details that made the biggest difference visually and on mobile:

1. **Depth-gated 24-tap linear pre-filter (Pass 1)**: Running a small Vogel-spiral pre-filter in linearized `gamma 2.2` space restricted to samples on the same depth plane (`1 - smoothstep(0.05, 0.22, abs(sDepth - d))`) lets bright specular points bloom continuously instead of breaking into sparse dots in Pass 2, without letting bright sky leak into dark foreground silhouettes.
2. **Separated near-field occluder composite (Pass 2)**: Pass 2 runs a 16-tap near-field dilation check followed by a 64-tap golden-angle Vogel spiral. Far/focal samples accumulate into `bgAcc` with a `sharpGuard` to prevent crisp foreground contours bleeding outward; near-field defocused samples (`sDepth > uFocusDepth + uDofSlab`) accumulate separately into `fgAcc` using scatter-as-gather disc coverage (`smoothstep(distPx - 1.6, distPx + 1.6, sRadPx + 0.8)`) and blend on top with `fgAlpha`. Foreground objects feather softly outward with no inner gray border.
3. **Zero-reflow `60fps` touch drag**: Element bounds are cached in `ResizeObserver` and refreshed once on `pointerdown`. During `pointermove`, the component makes zero `getBoundingClientRect()` calls and coalesces focus updates and `focuschange` events inside `requestAnimationFrame`. `touch-action: none` is applied only to the interactive `<canvas>` so surrounding page scrolling still works naturally (and `interactive="false"` restores `touch-action: auto`).
4. **Defensive fallback & cleanup**: If `depth-src` is missing, an analytic smooth portrait depth field takes over. If WebGL1 is unavailable or fires `webglcontextlost`, a separate sibling Canvas 2D element renders layered depth-selective blur so the user never sees a blank frame, while keeping the original `<canvas>` hidden in place to catch `webglcontextrestored`. `exportBlob()` restores preview FBO dimensions in `finally`, `IntersectionObserver` pauses offscreen draws, and `disconnectedCallback` deletes all GPU resources.

Limitations / tradeoffs to be upfront about:
- On software-rendered GPUs or 4K exports, 16 + 64 taps per fragment in Pass 2 is noticeably heavier than a separable Gaussian blur (previews cap at `1600 px` and depth grids cap at `512 px`).
- This component expects a grayscale depth map (`white = near`); if you want client-side monocular neural depth estimation built in, the full browser version is at https://malette.app/lens-blur/.

Sister MIT WebGL components if you're experimenting with single-photo 2.5D effects:
- https://malette.app/relight/ (`<relight-portrait>`)
- https://malette.app/3d-photo/ (`<depth-parallax-photo>`)

Happy to answer questions about the scatter-as-gather reach test, mobile WebGL1 precision quirks, or FBO lifecycle handling.
