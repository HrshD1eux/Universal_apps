import { GIFEncoder, quantize, applyPalette } from 'gifenc';

export interface SvgDimensions {
  width: number;
  height: number;
  viewBox?: string;
  hasViewBox: boolean;
  aspectRatio: number;
}

export interface GifConversionOptions {
  width?: number;
  height?: number;
  fps?: number;
  duration?: number; // in seconds
  backgroundColor?: string; // 'transparent' or hex
  maxColors?: number;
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
 * Parses SVG string to extract its intrinsic dimensions and viewBox.
 * Safe for both browser and SSR / Node.js build environments.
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

  let width = attrWidth > 0 ? attrWidth : vbWidth > 0 ? vbWidth : 300;
  let height = attrHeight > 0 ? attrHeight : vbHeight > 0 ? vbHeight : 300;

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
 * Detects whether the SVG has native SMIL or CSS animations.
 */
export function detectSvgAnimations(svgString: string): {
  hasAnimation: boolean;
  hasSmil: boolean;
  hasCssAnimation: boolean;
  detectedDuration: number;
} {
  const hasSmil = /<(animate|animateTransform|animateMotion|set)\b/i.test(svgString);
  const hasCssAnimation = /@keyframes|animation\s*:/i.test(svgString);

  let detectedDuration = 2.0;

  // Attempt to parse SMIL dur attribute if present
  const durMatch = svgString.match(/\bdur\s*=\s*["']([0-9.]+)(s|ms)?["']/i);
  if (durMatch) {
    const val = parseFloat(durMatch[1]);
    const unit = durMatch[2] || 's';
    if (!isNaN(val) && val > 0) {
      detectedDuration = unit === 'ms' ? val / 1000 : val;
    }
  } else {
    // Attempt to parse CSS animation duration if present
    const cssDurMatch = svgString.match(/(?:animation(?:-duration)?\s*:\s*[^;]*?)([0-9.]+)(s|ms)/i);
    if (cssDurMatch) {
      const val = parseFloat(cssDurMatch[1]);
      const unit = cssDurMatch[2] || 's';
      if (!isNaN(val) && val > 0) {
        detectedDuration = unit === 'ms' ? val / 1000 : val;
      }
    }
  }

  return {
    hasAnimation: hasSmil || hasCssAnimation,
    hasSmil,
    hasCssAnimation,
    detectedDuration: Math.min(Math.max(detectedDuration, 0.5), 8)
  };
}

/**
 * Normalizes an SVG string so that it has explicit width, height, and xmlns.
 * Safe for both browser and SSR / Node.js build environments.
 */
export function normalizeSvgString(
  svgString: string,
  targetWidth: number,
  targetHeight: number,
  timeOffset?: number // in seconds, for CSS animation stepping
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
    if (!existingViewBox) {
      const w = parseFloat(svgEl.getAttribute('width') || '0') || targetWidth;
      const h = parseFloat(svgEl.getAttribute('height') || '0') || targetHeight;
      svgEl.setAttribute('viewBox', `0 0 ${w} ${h}`);
    }

    svgEl.setAttribute('width', `${targetWidth}`);
    svgEl.setAttribute('height', `${targetHeight}`);

    // If timeOffset is provided for CSS animation stepping, inject paused animation-delay style
    if (timeOffset !== undefined && timeOffset >= 0) {
      const styleEl = doc.createElementNS('http://www.w3.org/2000/svg', 'style');
      styleEl.textContent = `
        *, *::before, *::after {
          animation-delay: -${timeOffset.toFixed(3)}s !important;
          animation-play-state: paused !important;
        }
      `;
      svgEl.insertBefore(styleEl, svgEl.firstChild);
    }

    return new XMLSerializer().serializeToString(doc);
  } catch {
    return svgString;
  }
}

/**
 * Loads SVG string into an HTMLImageElement safely.
 */
function loadSvgImage(svgString: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);

    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to load SVG into browser image element.'));
    };

    img.src = url;
  });
}

/**
 * Main conversion function: converts SVG (or frame sequence) into an optimized GIF,
 * faithfully preserving the SVG's own intrinsic animations without artificial presets.
 */
export async function convertSvgToGif(
  svgInputs: string[], // single SVG or sequence of SVG strings
  options: GifConversionOptions = {},
  onProgress?: (progress: FrameProgress) => void
): Promise<ConversionResult> {
  const firstSvg = svgInputs[0] || '';
  const dims = parseSvgDimensions(firstSvg);
  const anim = detectSvgAnimations(firstSvg);

  const isSequence = svgInputs.length > 1;
  const isAnimated = isSequence || anim.hasAnimation;

  // Determine width & height: keep natural dimensions, clamp between 64 and 512 for optimal performance
  let targetWidth = options.width || dims.width;
  let targetHeight = options.height || dims.height;

  if (!options.width && !options.height) {
    const maxDim = 400;
    if (targetWidth > maxDim || targetHeight > maxDim) {
      if (dims.aspectRatio >= 1) {
        targetWidth = maxDim;
        targetHeight = Math.round(maxDim / dims.aspectRatio);
      } else {
        targetHeight = maxDim;
        targetWidth = Math.round(maxDim * dims.aspectRatio);
      }
    }
  }

  targetWidth = Math.max(16, Math.min(1024, targetWidth));
  targetHeight = Math.max(16, Math.min(1024, targetHeight));

  const fps = options.fps || (isAnimated ? 20 : 1);
  const duration = options.duration || (isAnimated ? anim.detectedDuration : 0.1);
  const backgroundColor = options.backgroundColor || 'transparent';
  const maxColors = options.maxColors || 256;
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

  // Setup DOM container if SMIL stepping is needed
  let smilContainer: HTMLDivElement | null = null;
  let smilSvgEl: SVGSVGElement | null = null;

  if (anim.hasSmil && !isSequence) {
    smilContainer = document.createElement('div');
    smilContainer.style.position = 'fixed';
    smilContainer.style.left = '-9999px';
    smilContainer.style.top = '-9999px';
    smilContainer.style.width = `${targetWidth}px`;
    smilContainer.style.height = `${targetHeight}px`;
    smilContainer.style.visibility = 'hidden';
    smilContainer.innerHTML = normalizeSvgString(firstSvg, targetWidth, targetHeight);
    document.body.appendChild(smilContainer);
    smilSvgEl = smilContainer.querySelector('svg');
    if (smilSvgEl && typeof smilSvgEl.pauseAnimations === 'function') {
      smilSvgEl.pauseAnimations();
    }
  }

  try {
    for (let f = 0; f < totalFrames; f++) {
      const progressRatio = totalFrames > 1 ? f / totalFrames : 0;
      const currentTime = progressRatio * duration;

      onProgress?.({
        currentFrame: f + 1,
        totalFrames,
        stage: 'rendering',
        percent: Math.round(((f + 0.3) / totalFrames) * 100)
      });

      // Clear or fill background
      ctx.save();
      if (isTransparent) {
        ctx.clearRect(0, 0, targetWidth, targetHeight);
      } else {
        ctx.fillStyle = backgroundColor;
        ctx.fillRect(0, 0, targetWidth, targetHeight);
      }

      // Render frame image
      if (isSequence) {
        // Multi-frame sequence
        const frameSvg = normalizeSvgString(svgInputs[f], targetWidth, targetHeight);
        const img = await loadSvgImage(frameSvg);
        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
      } else if (anim.hasSmil && smilSvgEl) {
        // SMIL animated SVG
        if (typeof smilSvgEl.setCurrentTime === 'function') {
          smilSvgEl.setCurrentTime(currentTime);
        }
        const frameSvgStr = new XMLSerializer().serializeToString(smilSvgEl);
        const img = await loadSvgImage(frameSvgStr);
        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
      } else if (anim.hasCssAnimation) {
        // CSS animated SVG: stepped via negative animation-delay
        const frameSvg = normalizeSvgString(firstSvg, targetWidth, targetHeight, currentTime);
        const img = await loadSvgImage(frameSvg);
        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
      } else {
        // Static SVG
        const frameSvg = normalizeSvgString(firstSvg, targetWidth, targetHeight);
        const img = await loadSvgImage(frameSvg);
        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
      }

      ctx.restore();

      // Extract pixel data & quantize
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
        repeat: f === 0 ? 0 : undefined, // infinite loop for animated GIFs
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
  } finally {
    if (smilContainer && smilContainer.parentNode) {
      smilContainer.parentNode.removeChild(smilContainer);
    }
  }
}
