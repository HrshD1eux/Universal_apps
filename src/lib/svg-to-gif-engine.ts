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
 * Guarantees that browser Image rasterizer has non-zero natural dimensions.
 */
export function normalizeSvgString(
  svgString: string,
  targetWidth: number,
  targetHeight: number,
  timeOffset?: number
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
      const rawW = parseFloat(svgEl.getAttribute('width') || '0') || targetWidth;
      const rawH = parseFloat(svgEl.getAttribute('height') || '0') || targetHeight;
      svgEl.setAttribute('viewBox', `0 0 ${rawW} ${rawH}`);
    }

    // Force positive explicit dimensions for browser Image rasterization
    svgEl.setAttribute('width', `${targetWidth}`);
    svgEl.setAttribute('height', `${targetHeight}`);

    // If CSS animation time offset is requested, inject negative animation-delay to pause at timestamp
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
 * Safely converts an SVG string into an HTMLImageElement using a Base64 Data URI.
 * Guarantees zero blob-revocation race conditions and full vector rasterization.
 */
function loadSvgImage(svgString: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    let safeSvg = svgString;
    if (!safeSvg.includes('xmlns=')) {
      safeSvg = safeSvg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    }

    // Safe UTF-8 Base64 conversion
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
      // Fallback with URI component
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

  // Compute final dimensions
  let targetWidth = Math.round(dims.width * scale);
  let targetHeight = Math.round(dims.height * scale);

  // If live DOM element is available, adopt its rendered size
  if (options.domElement && options.domElement.clientWidth > 0 && options.domElement.clientHeight > 0) {
    targetWidth = Math.round(options.domElement.clientWidth * scale);
    targetHeight = Math.round(options.domElement.clientHeight * scale);
  }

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

  // Dynamically load html2canvas in browser
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let h2c: any = null;
  if (typeof window !== 'undefined' && options.domElement) {
    try {
      const mod = await import('html2canvas');
      h2c = mod.default || mod;
    } catch {
      h2c = null;
    }
  }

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

    // 2. Prepare normalized frame SVG
    let frameSvg: string;
    if (isSequence) {
      frameSvg = normalizeSvgString(svgInputs[f], targetWidth, targetHeight);
    } else if (anim.hasCssAnimation || anim.hasSmil) {
      frameSvg = normalizeSvgString(firstSvg, targetWidth, targetHeight, currentTime);
    } else {
      frameSvg = normalizeSvgString(firstSvg, targetWidth, targetHeight);
    }

    // 3. Render into canvas (prefer live DOM capture via html2canvas to capture foreignObject/CSS/fonts, fallback to Base64 image)
    let drawn = false;
    if (h2c && options.domElement) {
      try {
        if (f > 0 && isAnimated) {
          // Allow live browser animations to advance naturally
          await new Promise((resolve) => setTimeout(resolve, delayMs));
        }

        const h2cCanvas = await h2c(options.domElement, {
          backgroundColor: isTransparent ? null : backgroundColor,
          scale,
          logging: false,
          useCORS: true,
          allowTaint: true
        });

        if (h2cCanvas && h2cCanvas.width > 0 && h2cCanvas.height > 0) {
          const h2cCtx = h2cCanvas.getContext('2d');
          const testData = h2cCtx?.getImageData(0, 0, h2cCanvas.width, h2cCanvas.height)?.data;
          let hasPixels = false;
          if (testData) {
            for (let i = 3; i < testData.length; i += 4) {
              if (testData[i] > 10) {
                hasPixels = true;
                break;
              }
            }
          }

          if (hasPixels) {
            ctx.drawImage(h2cCanvas, 0, 0, targetWidth, targetHeight);
            drawn = true;
          }
        }
      } catch {
        drawn = false;
      }
    }

    if (!drawn) {
      const img = await loadSvgImage(frameSvg);
      ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
    }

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
