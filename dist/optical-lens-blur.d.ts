export type DepthMode = 'depth-map' | 'analytic-fallback';
export type RendererMode = 'webgl' | '2d' | 'none';
export type FocusChangeSource = 'pointer' | 'drag' | 'keyboard' | 'api' | 'attribute';

export interface DepthField {
  width: number;
  height: number;
  values: Float32Array;
  rgba: Uint8Array;
  source: DepthMode;
}

export interface ClampedDimensions {
  width: number;
  height: number;
  scaled: boolean;
}

export interface OpticalParams {
  aperture: number;
  stopNorm: number;
  dofSlab: number;
  maxRadiusPx: number;
}

export interface OpticalParamsInput {
  aperture?: number;
  shortSidePx?: number;
  maxRadius?: number | null;
  dofSlab?: number | null;
}

export interface CircleOfConfusionInput {
  depth: number;
  focusDepth: number;
  dofSlab: number;
  u?: number;
  v?: number;
  focusX?: number;
  focusY?: number;
  aspect?: number;
  radialAssist?: boolean;
}

export interface VogelSample {
  r: number;
  theta: number;
  x: number;
  y: number;
}

export interface FocusPoint {
  focusX: number;
  focusY: number;
  focusDepth: number;
}

export interface FocusChangeDetail extends FocusPoint {
  aperture: number;
  maxRadiusPx: number;
  dofSlab: number;
  depthMode: DepthMode;
  source: FocusChangeSource;
}

export interface LensBlurReadyDetail {
  renderer: RendererMode;
  webglVersion: 0 | 1;
  width: number;
  height: number;
  naturalWidth: number;
  naturalHeight: number;
  depthWidth: number;
  depthHeight: number;
  depthMode: DepthMode;
}

export interface LensBlurErrorDetail {
  message: string;
}

export interface LensBlurState extends FocusPoint {
  renderer: RendererMode;
  webglVersion: 0 | 1;
  contextLost: boolean;
  aperture: number;
  maxRadius: number | null;
  maxRadiusPx: number;
  dofSlab: number;
  dofSlabOverride: number | null;
  highlightBoost: number;
  split: boolean;
  splitPos: number;
  interactive: boolean;
  hasImage: boolean;
  hasDepthMap: boolean;
  depthMode: DepthMode;
  previewWidth: number;
  previewHeight: number;
  naturalWidth: number;
  naturalHeight: number;
  depthWidth: number;
  depthHeight: number;
  offscreenPaused: boolean;
  rafActive: boolean;
}

export interface RenderFrameParams {
  width: number;
  height: number;
  colorSource: CanvasImageSource;
  depth: DepthField;
  focusX: number;
  focusY: number;
  focusDepth: number;
  aperture: number;
  maxRadius: number | null;
  dofSlab: number | null;
  highlightBoost: number;
  split: boolean;
  splitPos: number;
  isExport?: boolean;
  colorWidth?: number;
  colorHeight?: number;
}

export declare const MAX_PREVIEW_DIMENSION: 1600;
export declare const MAX_EXPORT_DIMENSION: 4096;
export declare const MAX_DEPTH_DIMENSION: 512;
export declare const DEFAULT_DEPTH_W: 160;
export declare const DEFAULT_DEPTH_H: 200;
export declare const GOLDEN_ANGLE_RAD: 2.39996323;
export declare const DEFAULT_OPTICS: Readonly<{
  focusX: number;
  focusY: number;
  focusDepth: number;
  aperture: number;
  highlightBoost: number;
  splitPos: number;
}>;

export declare class OpticalLensBlurRenderer {
  canvas: HTMLCanvasElement;
  mode: RendererMode;
  webglVersion: 0 | 1;
  maxTextureSize: number;
  contextLost: boolean;
  constructor(canvas: HTMLCanvasElement, options?: { prefer2d?: boolean });
  init(): void;
  markContextLost(): void;
  uploadColor(source: CanvasImageSource, width: number, height: number): void;
  uploadDepth(depth: DepthField): void;
  ensurePrefilterFbo(width: number, height: number): boolean;
  render(params: RenderFrameParams): void;
  dispose(): void;
}

export declare class OpticalLensBlurElement extends HTMLElement {
  static observedAttributes: string[];
  src: string;
  depthSrc: string;
  focusX: number;
  focusY: number;
  focusDepth: number;
  aperture: number;
  maxRadius: number | null;
  dofSlab: number | null;
  highlightBoost: number;
  split: boolean;
  splitPos: number;
  interactive: boolean;
  aspect: string;
  showReticle: boolean;
  crossOrigin: string;

  setFocusPoint(u: number, v: number): FocusPoint;
  exportBlob(type?: string, quality?: number): Promise<Blob>;
  setDepthData(values: ArrayLike<number>, width: number, height: number, options?: { maxDimension?: number; regularize?: boolean }): void;
  clearDepthData(): void;
  getDepthDataUrl(): string;
  getState(): LensBlurState;
}

export declare function registerOpticalLensBlur(tagName?: string): boolean;
export declare function clamp(value: number, min: number, max: number): number;
export declare function clamp01(value: number): number;
export declare function smoothstep(edge0: number, edge1: number, x: number): number;
export declare function clampDimensions(
  width: number,
  height: number,
  maxDimension?: number,
  hardCap?: number,
): ClampedDimensions;
export declare function resolveAspectRatio(
  aspectAttr: string | null | undefined,
  imgWidth?: number,
  imgHeight?: number,
): number;
export declare function computeOpticalParams(input?: OpticalParamsInput): OpticalParams;
export declare function computeCircleOfConfusion(input: CircleOfConfusionInput): number;
export declare function vogelDiskSample(index: number, totalTaps: number): VogelSample;
export declare function dilateDepthField(values: Float32Array, width: number, height: number, passes?: number): Float32Array;
export declare function smoothDepthField(values: Float32Array, width: number, height: number, passes?: number): Float32Array;
export declare function packDepthRgba(values: Float32Array): Uint8Array;
export declare function downsampleDepthField(
  values: ArrayLike<number>,
  width: number,
  height: number,
  maxDim?: number,
): DepthField;
export declare function sampleDepthAt(depthField: DepthField, u: number, v: number): number;
export declare function createAnalyticPortraitDepth(
  width?: number,
  height?: number,
  lumaGrid?: ArrayLike<number> | null,
): DepthField;

declare global {
  interface HTMLElementEventMap {
    focuschange: CustomEvent<FocusChangeDetail>;
    'lens-blur-ready': CustomEvent<LensBlurReadyDetail>;
    'lens-blur-error': CustomEvent<LensBlurErrorDetail>;
    'lens-blur-context-lost': CustomEvent<void>;
    'lens-blur-context-restored': CustomEvent<void>;
  }

  interface HTMLElementTagNameMap {
    'optical-lens-blur': OpticalLensBlurElement;
  }
}
