import { GIFEncoder, quantize, applyPalette } from 'gifenc';

export type QualityPreset = 'high' | 'original' | 'compact';

export interface SvgDimensions {
  width: number;
  height: number;
  viewBox?: string;
  hasViewBox: boolean;
  aspectRatio: number;
}

export interface GifConversionOptions {
  domElement?: HTMLElement | null;
  quality?: QualityPreset;
  width?: number;
  height?: number;
  fps?: number;
  duration?: number; // in seconds
  backgroundColor?: string; // 'transparent' or hex
  maxColors?: number;
  padding?: number; // Extra margin / white space ratio (e.g. 0.10 for 10% whitespace)
}

export interface FrameProgress {
  currentFrame: number;
  totalFrames: number;
  stage: 'rendering' | 'quantizing' | 'encoding';
  percent: number;
}

export interface ConversionResult {
  blob: Blob;
  url: string;
  size: number;
  width: number;
  height: number;
  totalFrames: number;
  duration: number;
  isAnimated: boolean;
}

/**
 * Solves cubic bezier y value given control points and time x.
 */
function solveCubicBezier(x1: number, y1: number, x2: number, y2: number, t: number): number {
  if (x1 === y1 && x2 === y2) return t;
  let low = 0;
  let high = 1;
  let u = t;
  for (let i = 0; i < 16; i++) {
    const x = 3 * (1 - u) * (1 - u) * u * x1 + 3 * (1 - u) * u * u * x2 + u * u * u;
    if (Math.abs(x - t) < 0.001) break;
    if (x < t) low = u;
    else high = u;
    u = (low + high) / 2;
  }
  return 3 * (1 - u) * (1 - u) * u * y1 + 3 * (1 - u) * u * u * y2 + u * u * u;
}

/**
 * Safely parses SMIL/CSS time values into seconds (e.g. "0.5s", "500ms", "2").
 */
function parseTime(val: string | null | undefined): number {
  if (!val) return 0;
  const str = String(val).trim();
  const num = parseFloat(str);
  if (isNaN(num)) return 0;
  if (str.endsWith('ms')) return num / 1000;
  return num;
}

/**
 * Interpolates coordinate pairs, tuples, or single numbers.
 */
function interpolateTuple(val1: string, val2: string, ratio: number): string {
  const p1 = String(val1).trim().split(/[\s,]+/).map(Number);
  const p2 = String(val2).trim().split(/[\s,]+/).map(Number);
  if (p1.length > 1 && p1.length === p2.length && !p1.some(isNaN) && !p2.some(isNaN)) {
    return p1.map((v, i) => Number((v + (p2[i] - v) * ratio).toFixed(4))).join(' ');
  }
  const n1 = parseFloat(val1);
  const n2 = parseFloat(val2);
  if (!isNaN(n1) && !isNaN(n2)) {
    return String(Number((n1 + (n2 - n1) * ratio).toFixed(4)));
  }
  return ratio >= 0.5 ? val2 : val1;
}

/**
 * Evaluates a single SMIL animation element at a specific target time.
 */
function evaluateAnimationAtTime(
  anim: Element,
  targetTime: number
): string | null {
  const tag = anim.tagName.toLowerCase();
  const begin = parseTime(anim.getAttribute('begin'));
  const dur = parseTime(anim.getAttribute('dur'));
  const repeatCount = anim.getAttribute('repeatCount');
  const isIndefinite = repeatCount === 'indefinite';
  const repeatNum = !isIndefinite && repeatCount ? parseFloat(repeatCount) : 1;
  const totalDur = isIndefinite ? Infinity : dur * (isNaN(repeatNum) ? 1 : repeatNum);
  const fill = anim.getAttribute('fill') || 'remove';

  if (tag === 'set') {
    const to = anim.getAttribute('to');
    if (!to) return null;
    return targetTime >= begin ? to : null;
  }

  let valList: string[] = [];
  const rawValues = anim.getAttribute('values');
  if (rawValues) {
    valList = rawValues.split(';').map((s) => s.trim()).filter(Boolean);
  } else if (anim.getAttribute('from') && anim.getAttribute('to')) {
    valList = [anim.getAttribute('from')!, anim.getAttribute('to')!];
  } else if (anim.getAttribute('to')) {
    valList = ['0', anim.getAttribute('to')!];
  }

  if (valList.length === 0) return null;

  if (targetTime < begin) {
    return valList[0];
  }

  let activeRatio = 0;
  if (targetTime >= begin + totalDur) {
    if (fill === 'freeze') {
      activeRatio = 1.0;
    } else {
      return null;
    }
  } else {
    const elapsed = targetTime - begin;
    const currentCycle = dur > 0 ? (elapsed % dur) : 0;
    activeRatio = dur > 0 ? currentCycle / dur : 0;
  }

  if (valList.length === 1) return valList[0];

  let keyTimes = anim
    .getAttribute('keyTimes')
    ?.split(';')
    .map((s) => parseFloat(s.trim()))
    .filter((n) => !isNaN(n));

  if (!keyTimes || keyTimes.length !== valList.length) {
    keyTimes = valList.map((_, idx) => idx / (valList.length - 1));
  }

  let idx = 0;
  for (let k = 0; k < keyTimes.length - 1; k++) {
    if (activeRatio >= keyTimes[k] && activeRatio <= keyTimes[k + 1]) {
      idx = k;
      break;
    }
  }
  if (activeRatio >= 1.0) {
    idx = keyTimes.length - 2;
  }

  const t0 = keyTimes[idx];
  const t1 = keyTimes[idx + 1];
  const span = t1 - t0;
  let localRatio = span > 0 ? Math.max(0, Math.min(1, (activeRatio - t0) / span)) : 0;

  if (anim.getAttribute('calcMode') === 'spline') {
    const keySplinesStr = anim.getAttribute('keySplines');
    if (keySplinesStr) {
      const splines = keySplinesStr.split(';').map((s) => s.trim()).filter(Boolean);
      const splineStr = splines[idx] || splines[0];
      if (splineStr) {
        const pts = splineStr.split(/[\s,]+/).map(Number);
        if (pts.length === 4 && !pts.some(isNaN)) {
          localRatio = solveCubicBezier(pts[0], pts[1], pts[2], pts[3], localRatio);
        }
      }
    }
  }

  const v0 = valList[idx];
  const v1 = valList[idx + 1];
  return interpolateTuple(v0, v1, localRatio);
}

/**
 * Applies extra margin / white space to an SVG by expanding its viewBox.
 * Centers the artwork with uniform padding around all borders.
 */
export function applySvgPadding(svgString: string, paddingRatio: number): string {
  if (!svgString || !paddingRatio || paddingRatio <= 0) return svgString;

  if (typeof window !== 'undefined' && typeof DOMParser !== 'undefined') {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(svgString, 'image/svg+xml');
      const svgEl = doc.querySelector('svg');
      if (svgEl) {
        const existingViewBox = svgEl.getAttribute('viewBox');
        let minX = 0;
        let minY = 0;
        let vbW = 400;
        let vbH = 400;

        if (existingViewBox) {
          const parts = existingViewBox.trim().split(/[\s,]+/).map(Number);
          if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
            minX = parts[0];
            minY = parts[1];
            vbW = parts[2];
            vbH = parts[3];
          }
        } else {
          const w = parseFloat(svgEl.getAttribute('width') || '0');
          const h = parseFloat(svgEl.getAttribute('height') || '0');
          if (w > 0) vbW = w;
          if (h > 0) vbH = h;
        }

        const padX = vbW * paddingRatio;
        const padY = vbH * paddingRatio;
        const newVb = `${(minX - padX).toFixed(2)} ${(minY - padY).toFixed(2)} ${(vbW + padX * 2).toFixed(2)} ${(vbH + padY * 2).toFixed(2)}`;
        svgEl.setAttribute('viewBox', newVb);
        return new XMLSerializer().serializeToString(doc);
      }
    } catch {
      // Fallback to regex below
    }
  }

  // Regex fallback for SSR or fast string manipulation
  const vbMatch = svgString.match(/\bviewBox\s*=\s*["']([^"']+)["']/i);
  if (vbMatch) {
    const parts = vbMatch[1].trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
      const [minX, minY, vbWidth, vbHeight] = parts;
      const padX = vbWidth * paddingRatio;
      const padY = vbHeight * paddingRatio;
      const newVb = `${Number((minX - padX).toFixed(2))} ${Number((minY - padY).toFixed(2))} ${Number((vbWidth + padX * 2).toFixed(2))} ${Number((vbHeight + padY * 2).toFixed(2))}`;
      return svgString.replace(vbMatch[0], `viewBox="${newVb}"`);
    }
  }

  return svgString;
}

/**
 * Parses SVG string to extract its intrinsic dimensions and viewBox.
 * Prioritizes viewBox coordinate system to avoid downsampling physical units (e.g. mm/pt).
 */
export function parseSvgDimensions(svgString: string): SvgDimensions {
  let viewBoxAttr: string | null = null;
  let attrWidthStr: string | null = null;
  let attrHeightStr: string | null = null;

  if (typeof window !== 'undefined' && typeof DOMParser !== 'undefined') {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(svgString, 'image/svg+xml');
      const svgEl = doc.querySelector('svg');
      if (svgEl) {
        viewBoxAttr = svgEl.getAttribute('viewBox');
        attrWidthStr = svgEl.getAttribute('width');
        attrHeightStr = svgEl.getAttribute('height');
      }
    } catch {
      // Fallback to regex below
    }
  }

  // Regex fallback for SSR or malformed documents
  if (!viewBoxAttr && !attrWidthStr && !attrHeightStr) {
    const vbMatch = svgString.match(/\bviewBox\s*=\s*["']([^"']+)["']/i);
    if (vbMatch) viewBoxAttr = vbMatch[1];
    const wMatch = svgString.match(/<svg[^>]*\bwidth\s*=\s*["']([^"']+)["']/i);
    if (wMatch) attrWidthStr = wMatch[1];
    const hMatch = svgString.match(/<svg[^>]*\bheight\s*=\s*["']([^"']+)["']/i);
    if (hMatch) attrHeightStr = hMatch[1];
  }

  let vbWidth = 0;
  let vbHeight = 0;

  if (viewBoxAttr) {
    const parts = viewBoxAttr.trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
      vbWidth = parts[2];
      vbHeight = parts[3];
    }
  }

  const parseLength = (val: string | null): number => {
    if (!val) return 0;
    const num = parseFloat(val);
    if (isNaN(num)) return 0;
    if (val.endsWith('mm')) return num * 3.7795;
    if (val.endsWith('cm')) return num * 37.795;
    if (val.endsWith('in')) return num * 96;
    if (val.endsWith('pt')) return num * 1.333;
    return num;
  };

  const attrWidth = parseLength(attrWidthStr);
  const attrHeight = parseLength(attrHeightStr);

  // If viewBox coordinate dimensions exist, prioritize them to preserve artwork resolution
  let width = vbWidth > 0 ? vbWidth : attrWidth > 0 ? attrWidth : 400;
  let height = vbHeight > 0 ? vbHeight : attrHeight > 0 ? attrHeight : 400;

  if (vbWidth > 0 && attrWidth > 0 && vbWidth > attrWidth) {
    width = vbWidth;
    height = vbHeight;
  }

  width = Math.round(width);
  height = Math.round(height);

  const aspectRatio = width > 0 && height > 0 ? width / height : 1;

  return {
    width,
    height,
    viewBox: viewBoxAttr || undefined,
    hasViewBox: !!viewBoxAttr,
    aspectRatio
  };
}

/**
 * Accurately detects SVG animations (SMIL and CSS), accounting for all begin, dur, and repeatCount values.
 */
export function detectSvgAnimations(svgString: string): {
  hasAnimation: boolean;
  hasSmil: boolean;
  hasCssAnimation: boolean;
  detectedDuration: number;
} {
  const hasSmil = /<(?:animate|animateTransform|animateMotion|set)\b/i.test(svgString);
  const hasCssAnimation = /@keyframes|animation\s*:/i.test(svgString);

  let detectedDuration = 2.0;

  if (hasSmil) {
    const animRegex = /<(?:animate|animateTransform|animateMotion|set)\b([^>]*?)(?:\/?>)/gi;
    let match: RegExpExecArray | null;
    let maxFiniteTime = 0;
    let maxIntroTime = 0;
    let loopPeriod = 0;

    while ((match = animRegex.exec(svgString)) !== null) {
      const attrs = match[1];
      const beginMatch = attrs.match(/\bbegin\s*=\s*["']([^"']+)["']/i);
      const durMatch = attrs.match(/\bdur\s*=\s*["']([^"']+)["']/i);
      const repMatch = attrs.match(/\brepeatCount\s*=\s*["']([^"']+)["']/i);

      const begin = beginMatch ? parseTime(beginMatch[1]) : 0;
      const dur = durMatch ? parseTime(durMatch[1]) : 0;
      const isIndefinite = repMatch ? repMatch[1].toLowerCase() === 'indefinite' : false;
      const reps = !isIndefinite && repMatch ? parseFloat(repMatch[1]) : 1;

      if (isIndefinite) {
        maxIntroTime = Math.max(maxIntroTime, begin);
        loopPeriod = Math.max(loopPeriod, dur);
      } else if (dur > 0) {
        maxFiniteTime = Math.max(maxFiniteTime, begin + dur * (isNaN(reps) ? 1 : reps));
      }
    }

    if (maxFiniteTime > 0 && loopPeriod > 0) {
      detectedDuration = maxFiniteTime + loopPeriod;
    } else if (maxFiniteTime > 0) {
      detectedDuration = maxFiniteTime;
    } else if (loopPeriod > 0) {
      detectedDuration = maxIntroTime + loopPeriod;
    }
  } else if (hasCssAnimation) {
    const cssDurMatches = Array.from(svgString.matchAll(/(?:animation(?:-duration)?\s*:\s*[^;]*?)([0-9.]+)(s|ms)/gi));
    let maxCssDur = 0;
    for (const m of cssDurMatches) {
      const val = parseFloat(m[1]);
      const unit = m[2] || 's';
      const durSec = unit === 'ms' ? val / 1000 : val;
      if (!isNaN(durSec) && durSec > maxCssDur) {
        maxCssDur = durSec;
      }
    }
    if (maxCssDur > 0) {
      detectedDuration = maxCssDur;
    }
  }

  // Sensible bounds: minimum 0.5s, maximum 10s
  detectedDuration = Math.min(Math.max(detectedDuration, 0.5), 10.0);

  return {
    hasAnimation: hasSmil || hasCssAnimation,
    hasSmil,
    hasCssAnimation,
    detectedDuration: Number(detectedDuration.toFixed(2))
  };
}

/**
 * Evaluates an SVG document at timestamp t:
 * - Computes and applies all SMIL transforms, opacities, and filter values directly to target DOM elements.
 * - Injects paused CSS animation offsets for CSS keyframes.
 * - Expands viewBox by paddingRatio to provide clean whitespace margin around artwork.
 * - Strips SMIL animation tags so the browser renders a clean, static, high-fidelity vector frame.
 */
export function evaluateSmilSvgString(
  svgString: string,
  targetTime: number,
  targetWidth: number,
  targetHeight: number,
  paddingRatio: number = 0
): string {
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return svgString;
  }

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgString, 'image/svg+xml');
    const svgEl = doc.querySelector('svg');
    if (!svgEl) return svgString;

    if (!svgEl.getAttribute('xmlns')) {
      svgEl.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    }

    const existingViewBox = svgEl.getAttribute('viewBox');
    let minX = 0;
    let minY = 0;
    let vbW = targetWidth;
    let vbH = targetHeight;

    if (existingViewBox) {
      const parts = existingViewBox.trim().split(/[\s,]+/).map(Number);
      if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
        minX = parts[0];
        minY = parts[1];
        vbW = parts[2];
        vbH = parts[3];
      }
    } else {
      const rawW = parseFloat(svgEl.getAttribute('width') || '0');
      const rawH = parseFloat(svgEl.getAttribute('height') || '0');
      if (rawW > 0) vbW = rawW;
      if (rawH > 0) vbH = rawH;
    }

    // Apply extra margin / white space to viewBox if requested
    if (paddingRatio > 0) {
      const padX = vbW * paddingRatio;
      const padY = vbH * paddingRatio;
      svgEl.setAttribute(
        'viewBox',
        `${(minX - padX).toFixed(2)} ${(minY - padY).toFixed(2)} ${(vbW + padX * 2).toFixed(2)} ${(vbH + padY * 2).toFixed(2)}`
      );
    } else {
      svgEl.setAttribute('viewBox', `${minX} ${minY} ${vbW} ${vbH}`);
    }

    svgEl.setAttribute('width', `${targetWidth}`);
    svgEl.setAttribute('height', `${targetHeight}`);

    // If CSS animations are present, inject paused state with time offset
    const styleEl = doc.createElementNS('http://www.w3.org/2000/svg', 'style');
    styleEl.textContent = `
      *, *::before, *::after {
        animation-delay: -${targetTime.toFixed(3)}s !important;
        animation-play-state: paused !important;
      }
    `;
    svgEl.insertBefore(styleEl, svgEl.firstChild);

    // SMIL Animation evaluation
    const animElements = Array.from(doc.querySelectorAll('animate, animateTransform, animateMotion, set'));
    const elementTransforms = new Map<Element, string[]>();

    for (const anim of animElements) {
      const href = anim.getAttribute('href') || anim.getAttribute('xlink:href');
      const target = (href ? doc.querySelector(href) : anim.parentElement) as HTMLElement | SVGElement | null;
      if (!target) continue;

      const val = evaluateAnimationAtTime(anim, targetTime);
      const tag = anim.tagName.toLowerCase();
      const attrName = anim.getAttribute('attributeName') || (tag === 'animatetransform' ? 'transform' : '');

      if (val !== null && val !== undefined) {
        if (tag === 'animatetransform' || attrName === 'transform') {
          const type = anim.getAttribute('type') || 'translate';
          if (!elementTransforms.has(target)) {
            elementTransforms.set(target, []);
          }
          elementTransforms.get(target)!.push(`${type}(${val})`);
        } else if (attrName === 'opacity') {
          target.setAttribute('opacity', String(val));
          if ('style' in target) {
            target.style.opacity = String(val);
          }
        } else if (attrName === 'stroke-dashoffset') {
          target.setAttribute('stroke-dashoffset', String(val));
          if ('style' in target) {
            target.style.strokeDashoffset = String(val);
          }
        } else {
          target.setAttribute(attrName, String(val));
        }
      }
    }

    // Apply combined transforms to elements
    for (const [el, transformList] of elementTransforms.entries()) {
      el.setAttribute('transform', transformList.join(' '));
    }

    // Remove SMIL animation tags so the browser renders clean static vector snapshot
    for (const anim of animElements) {
      anim.remove();
    }

    return new XMLSerializer().serializeToString(doc);
  } catch {
    return svgString;
  }
}

/**
 * Safely converts an SVG string into an HTMLImageElement using a Base64 Data URI.
 */
function loadSvgImage(svgString: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    let safeSvg = svgString;
    if (!safeSvg.includes('xmlns=')) {
      safeSvg = safeSvg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    }

    let dataUri: string;
    try {
      const base64 = btoa(unescape(encodeURIComponent(safeSvg)));
      dataUri = `data:image/svg+xml;base64,${base64}`;
    } catch {
      dataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(safeSvg)}`;
    }

    img.onload = async () => {
      try {
        if ('decode' in img) {
          await img.decode();
        }
      } catch {
        // decode fallback
      }
      resolve(img);
    };

    img.onerror = () => {
      const fallback = new Image();
      fallback.crossOrigin = 'anonymous';
      fallback.onload = () => resolve(fallback);
      fallback.onerror = () => reject(new Error('Failed to rasterize SVG markup onto canvas.'));
      fallback.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(safeSvg)}`;
    };

    img.src = dataUri;
  });
}

/**
 * Main conversion function: converts SVG (or frame sequence) into an ultra high-quality GIF,
 * faithfully preserving the SVG's own intrinsic animations without empty frames.
 */
export async function convertSvgToGif(
  svgInputs: string[],
  options: GifConversionOptions = {},
  onProgress?: (progress: FrameProgress) => void
): Promise<ConversionResult> {
  const firstSvg = svgInputs[0] || '';
  const dims = parseSvgDimensions(firstSvg);
  const anim = detectSvgAnimations(firstSvg);

  const isSequence = svgInputs.length > 1;
  const isAnimated = isSequence || anim.hasAnimation;

  // Quality Preset: 'high' (Default) = 2x Retina Scale, 24 FPS, 256 Colors
  const quality = options.quality || 'high';
  let scale = 2; // Default Highest Quality
  let fps = 24;
  let maxColors = 256;

  if (quality === 'original') {
    scale = 1;
    fps = 20;
    maxColors = 256;
  } else if (quality === 'compact') {
    scale = 0.75;
    fps = 15;
    maxColors = 128;
  }

  // Padding / Extra Margin (Default: 0.10 for 10% whitespace margin around artwork)
  const paddingRatio = options.padding !== undefined ? options.padding : 0.10;

  // Compute final dimensions
  let targetWidth = Math.round(dims.width * scale);
  let targetHeight = Math.round(dims.height * scale);

  // Clamp maximum dimension to 1400px to maintain crisp quality while staying well within memory bounds
  const maxAllowed = 1400;
  if (targetWidth > maxAllowed || targetHeight > maxAllowed) {
    if (targetWidth >= targetHeight) {
      targetHeight = Math.round((maxAllowed / targetWidth) * targetHeight);
      targetWidth = maxAllowed;
    } else {
      targetWidth = Math.round((maxAllowed / targetHeight) * targetWidth);
      targetHeight = maxAllowed;
    }
  }

  targetWidth = Math.max(32, targetWidth);
  targetHeight = Math.max(32, targetHeight);

  const duration = options.duration || (isAnimated ? anim.detectedDuration : 0.1);
  const backgroundColor = options.backgroundColor || 'transparent';
  const isTransparent = !backgroundColor || backgroundColor === 'transparent';

  const totalFrames = isSequence
    ? svgInputs.length
    : isAnimated
    ? Math.max(2, Math.round(fps * duration))
    : 1;

  const delayMs = !isAnimated ? 100 : Math.max(20, Math.round(1000 / fps));

  const encoder = GIFEncoder();
  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Could not obtain Canvas 2D context.');

  for (let f = 0; f < totalFrames; f++) {
    const progressRatio = totalFrames > 1 ? f / totalFrames : 0;
    const currentTime = progressRatio * duration;

    onProgress?.({
      currentFrame: f + 1,
      totalFrames,
      stage: 'rendering',
      percent: Math.round(((f + 0.3) / totalFrames) * 100)
    });

    // 1. Clear or fill background
    ctx.save();
    if (isTransparent) {
      ctx.clearRect(0, 0, targetWidth, targetHeight);
    } else {
      ctx.fillStyle = backgroundColor;
      ctx.fillRect(0, 0, targetWidth, targetHeight);
    }

    // 2. Prepare evaluated frame SVG with extra margin / padding
    let frameSvg: string;
    if (isSequence) {
      frameSvg = evaluateSmilSvgString(svgInputs[f], 0, targetWidth, targetHeight, paddingRatio);
    } else if (isAnimated) {
      frameSvg = evaluateSmilSvgString(firstSvg, currentTime, targetWidth, targetHeight, paddingRatio);
    } else {
      frameSvg = evaluateSmilSvgString(firstSvg, 0, targetWidth, targetHeight, paddingRatio);
    }

    // 3. Render into canvas via browser native Image vector rasterization
    const img = await loadSvgImage(frameSvg);
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
    ctx.restore();

    // 4. Extract pixel data & quantize
    const imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
    const rgba = imageData.data;

    onProgress?.({
      currentFrame: f + 1,
      totalFrames,
      stage: 'quantizing',
      percent: Math.round(((f + 0.6) / totalFrames) * 100)
    });

    const format = isTransparent ? 'rgba4444' : 'rgb565';
    const palette = quantize(rgba, maxColors, {
      format,
      clearAlpha: isTransparent,
      clearAlphaThreshold: isTransparent ? 16 : 0
    });

    const index = applyPalette(rgba, palette, format);

    let transparentIndex = -1;
    if (isTransparent) {
      transparentIndex = palette.findIndex((p) => p[3] < 128);
    }

    onProgress?.({
      currentFrame: f + 1,
      totalFrames,
      stage: 'encoding',
      percent: Math.round(((f + 1.0) / totalFrames) * 100)
    });

    encoder.writeFrame(index, targetWidth, targetHeight, {
      palette,
      delay: delayMs,
      repeat: f === 0 ? 0 : undefined,
      transparent: transparentIndex !== -1,
      transparentIndex: transparentIndex !== -1 ? transparentIndex : undefined,
      dispose: isTransparent ? 2 : 1
    });
  }

  encoder.finish();
  const rawBytes = encoder.bytes();
  const blob = new Blob([rawBytes.buffer as ArrayBuffer], { type: 'image/gif' });
  const url = URL.createObjectURL(blob);

  return {
    blob,
    url,
    size: rawBytes.length,
    width: targetWidth,
    height: targetHeight,
    totalFrames,
    duration: !isAnimated ? 0 : totalFrames * (delayMs / 1000),
    isAnimated
  };
}
