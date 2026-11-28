import { GIFEncoder, quantize, applyPalette } from 'gifenc';

export type MotionPreset =
  | 'static'
  | 'spin'
  | 'pulse'
  | 'bounce'
  | 'float'
  | 'wobble'
  | 'fade'
  | 'shake'
  | 'hue-shift'
  | 'smil'
  | 'sequence';

export interface SvgDimensions {
  width: number;
  height: number;
  viewBox?: string;
  hasViewBox: boolean;
  aspectRatio: number;
}

export interface GifConversionOptions {
  width: number;
  height: number;
  fps: number;
  duration: number; // in seconds
  loop: number; // 0 for infinite, -1 for play once, n for n times
  backgroundColor: string; // 'transparent' or hex/rgb
  maxColors: number; // 16 to 256
  motionPreset: MotionPreset;
  clockwise?: boolean;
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
  frameThumbnails: string[];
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

  // Round to integer pixels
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
  suggestedDuration: number;
} {
  const hasSmil = /<(animate|animateTransform|animateMotion|set)\b/i.test(svgString);
  const hasCssAnimation = /@keyframes|animation\s*:/i.test(svgString);

  let suggestedDuration = 2.0;

  // Attempt to parse SMIL dur attribute if present
  const durMatch = svgString.match(/\bdur\s*=\s*["']([0-9.]+)(s|ms)?["']/i);
  if (durMatch) {
    const val = parseFloat(durMatch[1]);
    const unit = durMatch[2] || 's';
    if (!isNaN(val) && val > 0) {
      suggestedDuration = unit === 'ms' ? val / 1000 : val;
    }
  }

  return {
    hasAnimation: hasSmil || hasCssAnimation,
    hasSmil,
    hasCssAnimation,
    suggestedDuration: Math.min(Math.max(suggestedDuration, 0.5), 10)
  };
}

/**
 * Normalizes an SVG string so that it has explicit width, height, and xmlns.
 * Safe for both browser and SSR / Node.js build environments.
 */
export function normalizeSvgString(
  svgString: string,
  targetWidth: number,
  targetHeight: number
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

    return new XMLSerializer().serializeToString(doc);
  } catch {
    return svgString;
  }
}

/**
 * Computes procedural transformation state for a given motion preset and progress t in [0, 1].
 */
export function computeMotionTransform(
  preset: MotionPreset,
  progress: number, // 0 to 1
  canvasWidth: number,
  canvasHeight: number,
  clockwise = true
) {
  let rotate = 0;
  let scale = 1;
  let translateX = 0;
  let translateY = 0;
  let opacity = 1;
  let hueRotate = 0;

  const dir = clockwise ? 1 : -1;

  switch (preset) {
    case 'spin':
      rotate = 360 * progress * dir;
      break;

    case 'pulse':
      // Smooth sine curve: 1.0 -> 1.18 -> 1.0
      scale = 1 + 0.18 * Math.sin(progress * Math.PI * 2);
      break;

    case 'bounce': {
      // Parabolic bounce with floor squash
      const bounceHeight = canvasHeight * 0.22;
      const t = progress % 1;
      // 0 -> 0.5 down, 0.5 -> 1.0 up
      const phase = Math.sin(t * Math.PI);
      translateY = -bounceHeight * phase;
      if (phase < 0.15) {
        // squash at ground
        scale = 1 + (0.15 - phase) * 0.8;
      }
      break;
    }

    case 'float':
      // Gentle levitation
      translateY = Math.sin(progress * Math.PI * 2) * (canvasHeight * 0.08);
      break;

    case 'wobble':
      // Pendulum swing -16 deg to +16 deg
      rotate = Math.sin(progress * Math.PI * 2) * 16 * dir;
      break;

    case 'fade':
      // Opacity breathing 0.2 to 1.0
      opacity = 0.2 + 0.8 * (0.5 + 0.5 * Math.cos(progress * Math.PI * 2));
      break;

    case 'shake':
      // Rapid horizontal alert oscillation
      translateX = Math.sin(progress * Math.PI * 8) * (canvasWidth * 0.04);
      break;

    case 'hue-shift':
      hueRotate = 360 * progress;
      break;

    case 'static':
    case 'smil':
    case 'sequence':
    default:
      // No procedural transform
      break;
  }

  return { rotate, scale, translateX, translateY, opacity, hueRotate };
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
 * Main conversion function: converts SVG (or frame sequence) into an optimized GIF.
 */
export async function convertSvgToGif(
  svgInputs: string[], // single SVG or sequence of SVG strings
  options: GifConversionOptions,
  onProgress?: (progress: FrameProgress) => void
): Promise<ConversionResult> {
  const {
    width,
    height,
    fps,
    duration,
    loop,
    backgroundColor,
    maxColors,
    motionPreset,
    clockwise = true
  } = options;

  const isTransparent = !backgroundColor || backgroundColor === 'transparent';
  const isSequence = motionPreset === 'sequence' && svgInputs.length > 1;

  // Determine total frames
  let totalFrames = 1;
  if (motionPreset === 'static') {
    totalFrames = 1;
  } else if (isSequence) {
    totalFrames = svgInputs.length;
  } else {
    totalFrames = Math.max(1, Math.round(fps * duration));
  }

  // Calculate delay per frame in milliseconds
  // In GIF standard, delay is specified in 1/100ths of a second (10ms multiples)
  const delayMs = motionPreset === 'static' ? 100 : Math.max(20, Math.round(1000 / fps));

  // Initialize GIFEncoder
  const encoder = GIFEncoder();

  // Create working canvas
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Could not obtain Canvas 2D context.');

  const frameThumbnails: string[] = [];

  // Setup DOM container if SMIL stepping is needed
  let smilContainer: HTMLDivElement | null = null;
  let smilSvgEl: SVGSVGElement | null = null;

  if (motionPreset === 'smil') {
    smilContainer = document.createElement('div');
    smilContainer.style.position = 'fixed';
    smilContainer.style.left = '-9999px';
    smilContainer.style.top = '-9999px';
    smilContainer.style.width = `${width}px`;
    smilContainer.style.height = `${height}px`;
    smilContainer.style.visibility = 'hidden';
    smilContainer.innerHTML = normalizeSvgString(svgInputs[0], width, height);
    document.body.appendChild(smilContainer);
    smilSvgEl = smilContainer.querySelector('svg');
    if (smilSvgEl && typeof smilSvgEl.pauseAnimations === 'function') {
      smilSvgEl.pauseAnimations();
    }
  }

  // Pre-load base image for procedural transforms to avoid re-parsing SVG on every frame
  let baseImage: HTMLImageElement | null = null;
  if (!isSequence && motionPreset !== 'smil') {
    const normalizedSvg = normalizeSvgString(svgInputs[0], width, height);
    baseImage = await loadSvgImage(normalizedSvg);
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

      // 1. Prepare canvas background
      ctx.save();
      if (isTransparent) {
        ctx.clearRect(0, 0, width, height);
      } else {
        ctx.fillStyle = backgroundColor;
        ctx.fillRect(0, 0, width, height);
      }

      // 2. Render frame
      if (isSequence) {
        // Multi-frame sequence
        const frameSvg = normalizeSvgString(svgInputs[f], width, height);
        const seqImg = await loadSvgImage(frameSvg);
        ctx.drawImage(seqImg, 0, 0, width, height);
      } else if (motionPreset === 'smil' && smilSvgEl) {
        // Native SMIL frame stepping
        if (typeof smilSvgEl.setCurrentTime === 'function') {
          smilSvgEl.setCurrentTime(currentTime);
        }
        const frameSvgStr = new XMLSerializer().serializeToString(smilSvgEl);
        const smilImg = await loadSvgImage(frameSvgStr);
        ctx.drawImage(smilImg, 0, 0, width, height);
      } else if (baseImage) {
        // Procedural motion or static
        const transform = computeMotionTransform(
          motionPreset,
          progressRatio,
          width,
          height,
          clockwise
        );

        if (transform.opacity !== 1) {
          ctx.globalAlpha = transform.opacity;
        }

        if (transform.hueRotate !== 0) {
          ctx.filter = `hue-rotate(${transform.hueRotate}deg)`;
        }

        ctx.translate(
          width / 2 + transform.translateX,
          height / 2 + transform.translateY
        );

        if (transform.rotate !== 0) {
          ctx.rotate((transform.rotate * Math.PI) / 180);
        }

        if (transform.scale !== 1) {
          ctx.scale(transform.scale, transform.scale);
        }

        ctx.translate(-width / 2, -height / 2);
        ctx.drawImage(baseImage, 0, 0, width, height);
      }

      ctx.restore();

      // Capture thumbnail (for first 8 frames or static)
      if (f < 8 || f === totalFrames - 1) {
        frameThumbnails.push(canvas.toDataURL('image/png'));
      }

      // 3. Extract RGBA pixel data
      const imageData = ctx.getImageData(0, 0, width, height);
      const rgba = imageData.data;

      onProgress?.({
        currentFrame: f + 1,
        totalFrames,
        stage: 'quantizing',
        percent: Math.round(((f + 0.6) / totalFrames) * 100)
      });

      // 4. Quantize colors & palette
      // If transparent, use 'rgba4444' so transparency is retained
      const format = isTransparent ? 'rgba4444' : 'rgb565';
      const palette = quantize(rgba, maxColors, {
        format,
        clearAlpha: isTransparent,
        clearAlphaThreshold: isTransparent ? 16 : 0
      });

      const index = applyPalette(rgba, palette, format);

      // Find transparent color index in palette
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

      // 5. Write frame to GIF
      encoder.writeFrame(index, width, height, {
        palette,
        delay: delayMs,
        repeat: f === 0 ? loop : undefined,
        transparent: transparentIndex !== -1,
        transparentIndex: transparentIndex !== -1 ? transparentIndex : undefined,
        dispose: isTransparent ? 2 : 1 // 2 = restore to background color for clean transparency
      });
    }

    // Finalize GIF stream
    encoder.finish();
    const rawBytes = encoder.bytes();
    const blob = new Blob([rawBytes.buffer as ArrayBuffer], { type: 'image/gif' });
    const url = URL.createObjectURL(blob);

    return {
      blob,
      url,
      size: rawBytes.length,
      width,
      height,
      totalFrames,
      duration: motionPreset === 'static' ? 0 : totalFrames * (delayMs / 1000),
      frameThumbnails
    };
  } finally {
    if (smilContainer && smilContainer.parentNode) {
      smilContainer.parentNode.removeChild(smilContainer);
    }
  }
}
