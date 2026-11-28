'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FileImage,
  Upload,
  Download,
  Copy,
  Check,
  Sparkles,
  Layers,
  Sliders,
  Play,
  RotateCw,
  RotateCcw,
  RefreshCw,
  Eye,
  Settings2,
  Lock,
  Unlock,
  Film,
  Zap,
  Info,
  ChevronRight,
  ArrowLeft
} from 'lucide-react';
import { notifyCompleted, notifyCopied, notifyDownloaded, notifyError } from '@/lib/notify';
import {
  MotionPreset,
  parseSvgDimensions,
  detectSvgAnimations,
  convertSvgToGif,
  ConversionResult
} from '@/lib/svg-to-gif-engine';

// Sample 1: Mechanical Tech Gear
const SAMPLE_GEAR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200">
  <defs>
    <linearGradient id="gearGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#3b82f6" />
      <stop offset="100%" stop-color="#1d4ed8" />
    </linearGradient>
    <linearGradient id="coreGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#60a5fa" />
      <stop offset="100%" stop-color="#2563eb" />
    </linearGradient>
  </defs>
  <path fill="url(#gearGrad)" d="M112,20 L88,20 L84,38 C77,41 71,44 65,49 L49,39 L32,56 L42,72 C37,78 34,84 31,91 L13,95 L13,119 L31,123 C34,130 37,136 42,142 L32,158 L49,175 L65,165 C71,170 77,173 84,176 L88,194 L112,194 L116,176 C123,173 129,170 135,165 L151,175 L168,158 L158,142 C163,136 166,130 169,123 L187,119 L187,95 L169,91 C166,84 163,78 158,72 L168,56 L151,39 L135,49 C129,44 123,41 116,38 Z"/>
  <circle cx="100" cy="100" r="48" fill="#0f172a"/>
  <circle cx="100" cy="100" r="32" fill="url(#coreGrad)"/>
  <circle cx="100" cy="100" r="14" fill="#ffffff"/>
</svg>`;

// Sample 2: Neon Launch Rocket
const SAMPLE_ROCKET_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200">
  <defs>
    <linearGradient id="rocketBody" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#f87171" />
      <stop offset="100%" stop-color="#ef4444" />
    </linearGradient>
    <linearGradient id="flameGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#fbbf24" />
      <stop offset="50%" stop-color="#f97316" />
      <stop offset="100%" stop-color="#dc2626" />
    </linearGradient>
  </defs>
  <!-- Flame Exhaust -->
  <path fill="url(#flameGrad)" d="M86,145 Q100,195 100,195 Q100,195 114,145 Z"/>
  <!-- Fins -->
  <path fill="#b91c1c" d="M68,125 L50,150 L80,140 Z"/>
  <path fill="#b91c1c" d="M132,125 L150,150 L120,140 Z"/>
  <!-- Rocket Body -->
  <path fill="url(#rocketBody)" d="M100,25 C75,65 70,120 75,145 L125,145 C130,120 125,65 100,25 Z"/>
  <!-- Nose Cone Accent -->
  <path fill="#991b1b" d="M100,25 C88,48 83,70 80,85 L120,85 C117,70 112,48 100,25 Z"/>
  <!-- Porthole Window -->
  <circle cx="100" cy="105" r="16" fill="#38bdf8" stroke="#ffffff" stroke-width="4"/>
</svg>`;

// Sample 3: Glowing Heart Pulse
const SAMPLE_HEART_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200">
  <defs>
    <linearGradient id="heartGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ec4899" />
      <stop offset="50%" stop-color="#f43f5e" />
      <stop offset="100%" stop-color="#e11d48" />
    </linearGradient>
  </defs>
  <path fill="url(#heartGrad)" d="M100,170 C95,165 25,115 25,65 C25,38 48,18 75,18 C90,18 100,28 100,28 C100,28 110,18 125,18 C152,18 175,38 175,65 C175,115 105,165 100,170 Z"/>
  <path fill="#ffffff" opacity="0.3" d="M50,55 C45,65 45,75 52,85 C55,80 62,60 75,55 C70,50 55,45 50,55 Z"/>
</svg>`;

export default function SvgToGifStudio() {
  // Input State
  const [inputMode, setInputMode] = useState<'upload' | 'paste' | 'samples'>('samples');
  const [svgCode, setSvgCode] = useState<string>(SAMPLE_GEAR_SVG);
  const [fileList, setFileList] = useState<{ name: string; content: string }[]>([
    { name: 'sample-gear.svg', content: SAMPLE_GEAR_SVG }
  ]);
  const [currentFileIndex, setCurrentFileIndex] = useState(0);

  // Dimension & Settings
  const [outputWidth, setOutputWidth] = useState<number>(256);
  const [outputHeight, setOutputHeight] = useState<number>(256);
  const [lockAspectRatio, setLockAspectRatio] = useState<boolean>(true);
  const [originalAspect, setOriginalAspect] = useState<number>(1);

  // Animation & Motion Settings
  const [motionPreset, setMotionPreset] = useState<MotionPreset>('spin');
  const [fps, setFps] = useState<number>(20);
  const [duration, setDuration] = useState<number>(2.0);
  const [loopCount, setLoopCount] = useState<number>(0); // 0 = infinite
  const [clockwise, setClockwise] = useState<boolean>(true);

  // Quality & Background Settings
  const [bgType, setBgType] = useState<'transparent' | 'white' | 'dark' | 'custom'>('transparent');
  const [customBgColor, setCustomBgColor] = useState<string>('#ffffff');
  const [maxColors, setMaxColors] = useState<number>(256);

  // Output & Processing State
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [progress, setProgress] = useState<{ current: number; total: number; stage: string; percent: number } | null>(null);
  const [conversionResult, setConversionResult] = useState<ConversionResult | null>(null);
  const [previewTab, setPreviewTab] = useState<'gif' | 'svg' | 'filmstrip'>('gif');
  const [copied, setCopied] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Parse dimensions and detect SMIL whenever active SVG changes
  const activeSvg = useMemo(() => {
    if (fileList.length > 0 && currentFileIndex < fileList.length) {
      return fileList[currentFileIndex].content;
    }
    return svgCode;
  }, [fileList, currentFileIndex, svgCode]);

  const svgInfo = useMemo(() => {
    return parseSvgDimensions(activeSvg);
  }, [activeSvg]);

  const animInfo = useMemo(() => {
    return detectSvgAnimations(activeSvg);
  }, [activeSvg]);

  // Sync initial dimensions with SVG intrinsic dimensions
  useEffect(() => {
    if (svgInfo.width > 0 && svgInfo.height > 0) {
      setOriginalAspect(svgInfo.aspectRatio);
      // Default to sane size (e.g. 256 or clamp between 64 and 512)
      let defaultW = Math.min(Math.max(svgInfo.width, 128), 512);
      let defaultH = Math.round(defaultW / svgInfo.aspectRatio);
      setOutputWidth(defaultW);
      setOutputHeight(defaultH);
    }
  }, [svgInfo.width, svgInfo.height, svgInfo.aspectRatio]);

  // Auto-suggest SMIL if animated SVG detected and currently on spin
  useEffect(() => {
    if (animInfo.hasSmil) {
      setMotionPreset('smil');
      if (animInfo.suggestedDuration) {
        setDuration(animInfo.suggestedDuration);
      }
    }
  }, [animInfo.hasSmil, animInfo.suggestedDuration]);

  // Width / Height Handlers
  const handleWidthChange = (val: number) => {
    setOutputWidth(val);
    if (lockAspectRatio && originalAspect > 0) {
      setOutputHeight(Math.round(val / originalAspect));
    }
  };

  const handleHeightChange = (val: number) => {
    setOutputHeight(val);
    if (lockAspectRatio && originalAspect > 0) {
      setOutputWidth(Math.round(val * originalAspect));
    }
  };

  const handleScalePreset = (factor: number) => {
    const baseW = svgInfo.width || 256;
    const newW = Math.round(baseW * factor);
    const newH = Math.round(newW / (originalAspect || 1));
    setOutputWidth(newW);
    setOutputHeight(newH);
  };

  // Background computation
  const resolvedBgColor = useMemo(() => {
    if (bgType === 'transparent') return 'transparent';
    if (bgType === 'white') return '#ffffff';
    if (bgType === 'dark') return '#0f172a';
    return customBgColor;
  }, [bgType, customBgColor]);

  // File Upload Handler (Single or Multi-frame sequence)
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const loadedFiles: { name: string; content: string }[] = [];
    let readCount = 0;

    Array.from(files).forEach((file) => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const text = event.target?.result as string;
        if (text && text.includes('<svg')) {
          loadedFiles.push({ name: file.name, content: text });
        }
        readCount++;
        if (readCount === files.length) {
          if (loadedFiles.length > 0) {
            setFileList(loadedFiles);
            setCurrentFileIndex(0);
            setSvgCode(loadedFiles[0].content);
            if (loadedFiles.length > 1) {
              setMotionPreset('sequence');
            }
            notifyCompleted(`Loaded ${loadedFiles.length} SVG ${loadedFiles.length > 1 ? 'frames' : 'file'}`);
          } else {
            notifyError('No valid SVG files detected.');
          }
        }
      };
      reader.readAsText(file);
    });
  };

  // Convert SVG to GIF Execution
  const handleConvert = async () => {
    if (!activeSvg) {
      notifyError('Please provide an SVG file or code.');
      return;
    }

    setIsProcessing(true);
    setProgress({ current: 0, total: 1, stage: 'Preparing...', percent: 0 });

    try {
      const svgInputs =
        motionPreset === 'sequence' && fileList.length > 1
          ? fileList.map((f) => f.content)
          : [activeSvg];

      const result = await convertSvgToGif(
        svgInputs,
        {
          width: outputWidth,
          height: outputHeight,
          fps,
          duration,
          loop: loopCount,
          backgroundColor: resolvedBgColor,
          maxColors,
          motionPreset,
          clockwise
        },
        (p) => {
          setProgress({
            current: p.currentFrame,
            total: p.totalFrames,
            stage: p.stage,
            percent: p.percent
          });
        }
      );

      setConversionResult(result);
      setPreviewTab('gif');
      notifyCompleted(`GIF created! (${(result.size / 1024).toFixed(1)} KB, ${result.totalFrames} frames)`);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Conversion failed.';
      notifyError(message);
    } finally {
      setIsProcessing(false);
      setProgress(null);
    }
  };

  // Download GIF
  const handleDownload = () => {
    if (!conversionResult) return;
    const baseName =
      fileList[currentFileIndex]?.name.replace(/\.[^/.]+$/, '') || 'vector-animation';
    const filename = `${baseName}-${outputWidth}x${outputHeight}.gif`;

    const a = document.createElement('a');
    a.href = conversionResult.url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    notifyDownloaded(`Saved ${filename}`);
  };

  // Copy GIF to clipboard
  const handleCopy = async () => {
    if (!conversionResult) return;
    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([
          new ClipboardItem({ 'image/gif': conversionResult.blob })
        ]);
        setCopied(true);
        notifyCopied('GIF copied to clipboard!');
        setTimeout(() => setCopied(false), 2000);
      } else {
        throw new Error('Clipboard API not supported for binary images.');
      }
    } catch {
      notifyError('Direct GIF clipboard copy not supported by your browser. Please use Download.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 sm:p-6 lg:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Top Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Tools
              </Link>
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20">
                Studio
              </span>
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                100% Offline
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white flex items-center gap-2.5">
              <FileImage className="w-7 h-7 text-blue-500" />
              SVG to GIF Studio
            </h1>
            <p className="text-sm text-slate-400 max-w-2xl">
              Convert static and animated SVGs into optimized GIF89a graphics with customizable motion presets, high-speed NeuQuant quantization, and crisp alpha transparency.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button
              onClick={handleConvert}
              disabled={isProcessing}
              className="h-10 px-5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl shadow-lg shadow-blue-500/20 transition-all flex items-center gap-2"
            >
              {isProcessing ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  Generating...
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  Generate GIF
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Main Workspace Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Configuration Controls (7 Cols) */}
          <div className="lg:col-span-7 space-y-6">
            {/* Input Method Selector */}
            <Card className="bg-slate-900/90 border-slate-800 shadow-xl backdrop-blur-sm">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm font-bold text-slate-200 flex items-center gap-2">
                    <Upload className="w-4 h-4 text-blue-400" />
                    SVG Source
                  </CardTitle>
                  <div className="flex bg-slate-950 p-1 rounded-lg border border-slate-800 text-xs font-medium">
                    <button
                      onClick={() => setInputMode('samples')}
                      className={`px-3 py-1 rounded-md transition-all ${
                        inputMode === 'samples'
                          ? 'bg-blue-600 text-white font-bold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Presets
                    </button>
                    <button
                      onClick={() => setInputMode('upload')}
                      className={`px-3 py-1 rounded-md transition-all ${
                        inputMode === 'upload'
                          ? 'bg-blue-600 text-white font-bold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Upload
                    </button>
                    <button
                      onClick={() => setInputMode('paste')}
                      className={`px-3 py-1 rounded-md transition-all ${
                        inputMode === 'paste'
                          ? 'bg-blue-600 text-white font-bold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Raw Code
                    </button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {inputMode === 'samples' && (
                  <div className="grid grid-cols-3 gap-3">
                    <button
                      onClick={() => {
                        setSvgCode(SAMPLE_GEAR_SVG);
                        setFileList([{ name: 'tech-gear.svg', content: SAMPLE_GEAR_SVG }]);
                        setMotionPreset('spin');
                      }}
                      className="p-3 rounded-xl border border-slate-800 bg-slate-950 hover:border-blue-500/50 hover:bg-slate-900 transition-all text-left flex flex-col items-center gap-2 group"
                    >
                      <div className="w-12 h-12 rounded-lg bg-blue-500/10 flex items-center justify-center p-1.5 group-hover:scale-105 transition-transform">
                        <div
                          dangerouslySetInnerHTML={{ __html: SAMPLE_GEAR_SVG }}
                          className="w-full h-full [&>svg]:w-full [&>svg]:h-full"
                        />
                      </div>
                      <span className="text-xs font-bold text-slate-200">Tech Gear</span>
                      <span className="text-[10px] text-slate-400">Continuous Spin</span>
                    </button>

                    <button
                      onClick={() => {
                        setSvgCode(SAMPLE_ROCKET_SVG);
                        setFileList([{ name: 'space-rocket.svg', content: SAMPLE_ROCKET_SVG }]);
                        setMotionPreset('bounce');
                      }}
                      className="p-3 rounded-xl border border-slate-800 bg-slate-950 hover:border-red-500/50 hover:bg-slate-900 transition-all text-left flex flex-col items-center gap-2 group"
                    >
                      <div className="w-12 h-12 rounded-lg bg-red-500/10 flex items-center justify-center p-1.5 group-hover:scale-105 transition-transform">
                        <div
                          dangerouslySetInnerHTML={{ __html: SAMPLE_ROCKET_SVG }}
                          className="w-full h-full [&>svg]:w-full [&>svg]:h-full"
                        />
                      </div>
                      <span className="text-xs font-bold text-slate-200">Rocket</span>
                      <span className="text-[10px] text-slate-400">Launch Bounce</span>
                    </button>

                    <button
                      onClick={() => {
                        setSvgCode(SAMPLE_HEART_SVG);
                        setFileList([{ name: 'neon-heart.svg', content: SAMPLE_HEART_SVG }]);
                        setMotionPreset('pulse');
                      }}
                      className="p-3 rounded-xl border border-slate-800 bg-slate-950 hover:border-pink-500/50 hover:bg-slate-900 transition-all text-left flex flex-col items-center gap-2 group"
                    >
                      <div className="w-12 h-12 rounded-lg bg-pink-500/10 flex items-center justify-center p-1.5 group-hover:scale-105 transition-transform">
                        <div
                          dangerouslySetInnerHTML={{ __html: SAMPLE_HEART_SVG }}
                          className="w-full h-full [&>svg]:w-full [&>svg]:h-full"
                        />
                      </div>
                      <span className="text-xs font-bold text-slate-200">Heart</span>
                      <span className="text-[10px] text-slate-400">Pulse / Heartbeat</span>
                    </button>
                  </div>
                )}

                {inputMode === 'upload' && (
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="border-2 border-dashed border-slate-700 hover:border-blue-500 rounded-2xl p-6 text-center cursor-pointer bg-slate-950/50 hover:bg-slate-950 transition-all group"
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".svg"
                      multiple
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                    <div className="flex flex-col items-center gap-2">
                      <div className="w-12 h-12 rounded-full bg-blue-500/10 text-blue-400 flex items-center justify-center group-hover:scale-110 transition-transform">
                        <Upload className="w-6 h-6" />
                      </div>
                      <p className="text-xs font-bold text-slate-200">
                        Click to upload or drag & drop SVG file(s)
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Upload a single SVG or select multiple SVGs for frame sequence animation
                      </p>
                      {fileList.length > 0 && (
                        <div className="mt-2 text-xs text-emerald-400 font-semibold bg-emerald-500/10 px-3 py-1 rounded-full border border-emerald-500/20">
                          {fileList.length} file{fileList.length > 1 ? 's' : ''} currently loaded
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {inputMode === 'paste' && (
                  <div className="space-y-2">
                    <Textarea
                      value={svgCode}
                      onChange={(e) => {
                        setSvgCode(e.target.value);
                        setFileList([{ name: 'pasted-vector.svg', content: e.target.value }]);
                      }}
                      placeholder="<svg xmlns='http://www.w3.org/2000/svg' ...>...</svg>"
                      className="h-32 font-mono text-xs bg-slate-950 border-slate-800 text-slate-300 focus:border-blue-500"
                    />
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>Intrinsic: {svgInfo.width}×{svgInfo.height} px</span>
                      <span>Aspect Ratio: {originalAspect.toFixed(2)}</span>
                    </div>
                  </div>
                )}

                {/* Animation Detection Alert */}
                {animInfo.hasAnimation && (
                  <div className="p-3 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center gap-3">
                    <Zap className="w-4 h-4 text-purple-400 shrink-0" />
                    <div className="text-xs text-purple-200">
                      <span className="font-bold">Animated SVG Detected:</span> Contains{' '}
                      {animInfo.hasSmil ? 'native SMIL <animate>' : 'CSS keyframe'} tags. The &quot;SMIL Native&quot; preset captures each state frame-by-frame.
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Motion Presets Grid */}
            <Card className="bg-slate-900/90 border-slate-800 shadow-xl">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm font-bold text-slate-200 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-amber-400" />
                    Motion & Animation Presets
                  </CardTitle>
                  {['spin', 'wobble'].includes(motionPreset) && (
                    <button
                      onClick={() => setClockwise(!clockwise)}
                      className="text-xs text-slate-400 hover:text-white flex items-center gap-1.5 bg-slate-950 px-2 py-1 rounded-md border border-slate-800"
                    >
                      {clockwise ? <RotateCw className="w-3.5 h-3.5 text-blue-400" /> : <RotateCcw className="w-3.5 h-3.5 text-amber-400" />}
                      <span>{clockwise ? 'Clockwise' : 'Counter-Clockwise'}</span>
                    </button>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { id: 'static', label: 'Static (1-Frame)', desc: 'Pure single GIF' },
                    { id: 'spin', label: 'Spin 360°', desc: 'Continuous loop' },
                    { id: 'pulse', label: 'Pulse / Heartbeat', desc: 'Smooth scale' },
                    { id: 'bounce', label: 'Bounce & Squash', desc: 'Floor gravity' },
                    { id: 'float', label: 'Float / Levitate', desc: 'Sine wave hover' },
                    { id: 'wobble', label: 'Wobble', desc: 'Pendulum swing' },
                    { id: 'fade', label: 'Fade / Breathe', desc: 'Alpha opacity' },
                    { id: 'shake', label: 'Shake / Jitter', desc: 'Alert vibration' },
                    { id: 'hue-shift', label: 'Color Cycle', desc: '360° Hue shift' },
                    { id: 'smil', label: 'SMIL Native', desc: 'Internal timeline' },
                    { id: 'sequence', label: 'Multi-Sequence', desc: `${fileList.length} SVG frames` }
                  ].map((preset) => (
                    <button
                      key={preset.id}
                      onClick={() => setMotionPreset(preset.id as MotionPreset)}
                      disabled={preset.id === 'sequence' && fileList.length <= 1}
                      className={`p-2.5 rounded-xl border text-left transition-all ${
                        motionPreset === preset.id
                          ? 'border-blue-500 bg-blue-500/10 text-white font-bold shadow-sm'
                          : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                      } ${preset.id === 'sequence' && fileList.length <= 1 ? 'opacity-40 cursor-not-allowed' : ''}`}
                    >
                      <div className="text-xs font-semibold leading-tight">{preset.label}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">{preset.desc}</div>
                    </button>
                  ))}
                </div>
              </CardContent>
            </Card>

            {/* Resolution & Dimensions */}
            <Card className="bg-slate-900/90 border-slate-800 shadow-xl">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-bold text-slate-200 flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-emerald-400" />
                  Dimensions & Frame Rate
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Width & Height */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-medium text-slate-300">
                      <span>Resolution (px)</span>
                      <button
                        onClick={() => setLockAspectRatio(!lockAspectRatio)}
                        className={`flex items-center gap-1 text-[11px] px-2 py-0.5 rounded transition-colors ${
                          lockAspectRatio
                            ? 'text-blue-400 bg-blue-500/10'
                            : 'text-slate-400 bg-slate-800'
                        }`}
                      >
                        {lockAspectRatio ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                        {lockAspectRatio ? 'Locked Aspect' : 'Freeform'}
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] text-slate-400">Width</label>
                        <input
                          type="number"
                          value={outputWidth}
                          min={16}
                          max={1024}
                          step={8}
                          onChange={(e) => handleWidthChange(Number(e.target.value) || 32)}
                          className="w-full h-9 bg-slate-950 border border-slate-800 rounded-lg px-2.5 text-xs text-white focus:outline-none focus:border-blue-500"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400">Height</label>
                        <input
                          type="number"
                          value={outputHeight}
                          min={16}
                          max={1024}
                          step={8}
                          onChange={(e) => handleHeightChange(Number(e.target.value) || 32)}
                          className="w-full h-9 bg-slate-950 border border-slate-800 rounded-lg px-2.5 text-xs text-white focus:outline-none focus:border-blue-500"
                        />
                      </div>
                    </div>
                    {/* Scale Presets */}
                    <div className="flex gap-1.5 pt-1">
                      {[0.5, 1, 1.5, 2, 4].map((scale) => (
                        <button
                          key={scale}
                          onClick={() => handleScalePreset(scale)}
                          className="px-2 py-1 rounded bg-slate-950 hover:bg-slate-800 text-[10px] font-semibold text-slate-400 hover:text-white border border-slate-800"
                        >
                          {scale}x
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* FPS & Duration */}
                  <div className="space-y-3">
                    <div>
                      <div className="flex items-center justify-between text-xs font-medium text-slate-300 mb-1">
                        <span>Frame Rate</span>
                        <span className="font-mono text-blue-400 font-bold">{fps} FPS</span>
                      </div>
                      <Slider
                        value={[fps]}
                        min={10}
                        max={30}
                        step={1}
                        onValueChange={(val) => setFps(val[0])}
                        disabled={motionPreset === 'static'}
                        className="py-1"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs font-medium text-slate-300 mb-1">
                        <span>Duration</span>
                        <span className="font-mono text-blue-400 font-bold">
                          {motionPreset === 'static' ? '0.1s' : `${duration.toFixed(1)}s`}
                        </span>
                      </div>
                      <Slider
                        value={[duration]}
                        min={0.5}
                        max={5.0}
                        step={0.1}
                        onValueChange={(val) => setDuration(val[0])}
                        disabled={motionPreset === 'static' || motionPreset === 'sequence'}
                        className="py-1"
                      />
                      <div className="text-[10px] text-slate-400 mt-1 flex justify-between">
                        <span>
                          Total Frames: {motionPreset === 'static' ? 1 : Math.round(fps * duration)}
                        </span>
                        <span>Delay: {Math.round(1000 / fps)}ms / frame</span>
                      </div>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Background & Quality Compression */}
            <Card className="bg-slate-900/90 border-slate-800 shadow-xl">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-bold text-slate-200 flex items-center gap-2">
                  <Settings2 className="w-4 h-4 text-purple-400" />
                  Background & Palette Quantization
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Background Selector */}
                  <div className="space-y-2">
                    <label className="text-xs font-medium text-slate-300">Background Fill</label>
                    <div className="grid grid-cols-4 gap-2">
                      <button
                        onClick={() => setBgType('transparent')}
                        className={`h-9 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 transition-all ${
                          bgType === 'transparent'
                            ? 'border-blue-500 bg-blue-500/10 text-white font-bold'
                            : 'border-slate-800 bg-slate-950 text-slate-400'
                        }`}
                      >
                        <span className="w-3 h-3 rounded-full border border-slate-600 bg-[linear-gradient(45deg,#ccc_25%,transparent_25%),linear-gradient(-45deg,#ccc_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#ccc_75%),linear-gradient(-45deg,transparent_75%,#ccc_75%)] bg-[size:6px_6px]" />
                        Alpha
                      </button>
                      <button
                        onClick={() => setBgType('white')}
                        className={`h-9 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 transition-all ${
                          bgType === 'white'
                            ? 'border-blue-500 bg-blue-500/10 text-white font-bold'
                            : 'border-slate-800 bg-slate-950 text-slate-400'
                        }`}
                      >
                        <span className="w-3 h-3 rounded-full bg-white border border-slate-300" />
                        White
                      </button>
                      <button
                        onClick={() => setBgType('dark')}
                        className={`h-9 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 transition-all ${
                          bgType === 'dark'
                            ? 'border-blue-500 bg-blue-500/10 text-white font-bold'
                            : 'border-slate-800 bg-slate-950 text-slate-400'
                        }`}
                      >
                        <span className="w-3 h-3 rounded-full bg-slate-900 border border-slate-700" />
                        Dark
                      </button>
                      <div className="relative">
                        <input
                          type="color"
                          value={customBgColor}
                          onChange={(e) => {
                            setCustomBgColor(e.target.value);
                            setBgType('custom');
                          }}
                          className="w-full h-9 rounded-lg cursor-pointer bg-slate-950 border border-slate-800 p-1"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Color Palette (NeuQuant) */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-medium text-slate-300">
                      <span>Color Palette Depth</span>
                      <span className="font-mono text-purple-400 font-bold">{maxColors} Colors</span>
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      {[256, 128, 64, 32].map((num) => (
                        <button
                          key={num}
                          onClick={() => setMaxColors(num)}
                          className={`h-9 rounded-lg border text-xs font-medium transition-all ${
                            maxColors === num
                              ? 'border-purple-500 bg-purple-500/10 text-white font-bold'
                              : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-white'
                          }`}
                        >
                          {num}
                        </button>
                      ))}
                    </div>
                    <p className="text-[10px] text-slate-400">
                      NeuQuant color quantization: 256 for photographic gradients, 64-128 for flat icons.
                    </p>
                  </div>
                </div>

                {/* Looping Control */}
                <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-xs">
                  <span className="text-slate-300 font-medium">Infinite Animation Loop</span>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-400">
                      {loopCount === 0 ? 'Loop Forever' : 'Play Once'}
                    </span>
                    <Switch
                      checked={loopCount === 0}
                      onCheckedChange={(checked) => setLoopCount(checked ? 0 : -1)}
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Right Column: Live Output & Filmstrip Preview (5 Cols) */}
          <div className="lg:col-span-5 space-y-6 lg:sticky lg:top-6">
            <Card className="bg-slate-900/90 border-slate-800 shadow-xl overflow-hidden">
              <CardHeader className="pb-3 border-b border-slate-800/80">
                <div className="flex items-center justify-between">
                  <div className="flex bg-slate-950 p-1 rounded-lg border border-slate-800 text-xs font-medium">
                    <button
                      onClick={() => setPreviewTab('gif')}
                      className={`px-3 py-1 rounded-md transition-all ${
                        previewTab === 'gif'
                          ? 'bg-blue-600 text-white font-bold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      GIF Result
                    </button>
                    <button
                      onClick={() => setPreviewTab('svg')}
                      className={`px-3 py-1 rounded-md transition-all ${
                        previewTab === 'svg'
                          ? 'bg-blue-600 text-white font-bold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Source Vector
                    </button>
                    <button
                      onClick={() => setPreviewTab('filmstrip')}
                      className={`px-3 py-1 rounded-md transition-all ${
                        previewTab === 'filmstrip'
                          ? 'bg-blue-600 text-white font-bold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Filmstrip ({conversionResult?.frameThumbnails.length || 0})
                    </button>
                  </div>

                  {conversionResult && (
                    <span className="text-xs font-mono font-bold text-emerald-400 bg-emerald-500/10 px-2.5 py-0.5 rounded-full border border-emerald-500/20">
                      {(conversionResult.size / 1024).toFixed(1)} KB
                    </span>
                  )}
                </div>
              </CardHeader>
              <CardContent className="p-6">
                {/* Active Progress Bar */}
                {isProcessing && progress && (
                  <div className="space-y-3 py-8">
                    <div className="flex items-center justify-between text-xs text-slate-300 font-medium">
                      <span className="capitalize">{progress.stage} frames...</span>
                      <span className="font-mono text-blue-400 font-bold">
                        {progress.current} / {progress.total} ({progress.percent}%)
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-950 overflow-hidden border border-slate-800">
                      <div
                        className="h-full bg-gradient-to-r from-blue-600 to-emerald-500 transition-all duration-150"
                        style={{ width: `${progress.percent}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-400 text-center animate-pulse">
                      Processing high-speed client-side frame rendering & LZW encoding...
                    </p>
                  </div>
                )}

                {/* Tab: GIF Result */}
                {!isProcessing && previewTab === 'gif' && (
                  <div className="space-y-4">
                    <div
                      className={`w-full aspect-square max-h-[380px] rounded-2xl flex items-center justify-center p-4 border border-slate-800 relative overflow-hidden ${
                        bgType === 'transparent'
                          ? 'bg-[linear-gradient(45deg,#1e293b_25%,transparent_25%),linear-gradient(-45deg,#1e293b_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#1e293b_75%),linear-gradient(-45deg,transparent_75%,#1e293b_75%)] bg-[size:16px_16px] bg-slate-950'
                          : ''
                      }`}
                      style={{
                        backgroundColor: bgType !== 'transparent' ? resolvedBgColor : undefined
                      }}
                    >
                      {conversionResult ? (
                        <img
                          src={conversionResult.url}
                          alt="Rendered GIF"
                          className="max-w-full max-h-full object-contain drop-shadow-md rounded-lg"
                        />
                      ) : (
                        <div className="text-center space-y-2 p-6">
                          <Film className="w-10 h-10 text-slate-600 mx-auto" />
                          <p className="text-xs font-semibold text-slate-400">
                            No GIF generated yet.
                          </p>
                          <p className="text-[11px] text-slate-400">
                            Click &quot;Generate GIF&quot; above to render with current settings.
                          </p>
                        </div>
                      )}
                    </div>

                    {conversionResult && (
                      <div className="space-y-3">
                        <div className="grid grid-cols-4 gap-2 text-center text-xs">
                          <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
                            <div className="text-[10px] text-slate-400">Size</div>
                            <div className="font-mono font-bold text-white">
                              {(conversionResult.size / 1024).toFixed(1)} KB
                            </div>
                          </div>
                          <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
                            <div className="text-[10px] text-slate-400">Resolution</div>
                            <div className="font-mono font-bold text-white">
                              {conversionResult.width}×{conversionResult.height}
                            </div>
                          </div>
                          <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
                            <div className="text-[10px] text-slate-400">Frames</div>
                            <div className="font-mono font-bold text-white">
                              {conversionResult.totalFrames}
                            </div>
                          </div>
                          <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
                            <div className="text-[10px] text-slate-400">FPS</div>
                            <div className="font-mono font-bold text-white">{fps}</div>
                          </div>
                        </div>

                        <div className="flex gap-2">
                          <Button
                            onClick={handleDownload}
                            className="flex-1 h-10 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20"
                          >
                            <Download className="w-4 h-4" />
                            Download GIF
                          </Button>
                          <Button
                            onClick={handleCopy}
                            variant="outline"
                            className="h-10 px-4 border-slate-700 bg-slate-950 hover:bg-slate-800 text-slate-200 rounded-xl flex items-center gap-2"
                          >
                            {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                            {copied ? 'Copied' : 'Copy'}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Tab: Source Vector */}
                {!isProcessing && previewTab === 'svg' && (
                  <div className="space-y-4">
                    <div className="w-full aspect-square max-h-[380px] rounded-2xl flex items-center justify-center p-6 border border-slate-800 bg-slate-950">
                      <div
                        dangerouslySetInnerHTML={{ __html: activeSvg }}
                        className="max-w-full max-h-full flex items-center justify-center [&>svg]:max-w-full [&>svg]:max-h-full"
                      />
                    </div>
                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-400 flex justify-between">
                      <span>Source XML Size: {(activeSvg.length / 1024).toFixed(1)} KB</span>
                      <span>Intrinsic Box: {svgInfo.width}×{svgInfo.height}</span>
                    </div>
                  </div>
                )}

                {/* Tab: Filmstrip Thumbnails */}
                {!isProcessing && previewTab === 'filmstrip' && (
                  <div className="space-y-4">
                    {conversionResult && conversionResult.frameThumbnails.length > 0 ? (
                      <div className="grid grid-cols-4 gap-2 max-h-[380px] overflow-y-auto pr-1">
                        {conversionResult.frameThumbnails.map((thumb, idx) => (
                          <div
                            key={idx}
                            className="rounded-lg bg-slate-950 border border-slate-800 p-2 text-center space-y-1"
                          >
                            <img
                              src={thumb}
                              alt={`Frame ${idx + 1}`}
                              className="w-full aspect-square object-contain mx-auto rounded"
                            />
                            <div className="text-[10px] font-mono text-slate-400">
                              Frame {idx + 1}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-12 text-xs text-slate-400">
                        Generate a GIF to inspect extracted individual frames.
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Quick Tips */}
            <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800/80 text-xs text-slate-400 space-y-2">
              <div className="flex items-center gap-1.5 font-bold text-slate-300">
                <Info className="w-3.5 h-3.5 text-blue-400" />
                Tips for Best GIF Quality:
              </div>
              <ul className="list-disc pl-4 space-y-1 text-[11px] leading-relaxed">
                <li>
                  <strong className="text-slate-300">Transparent Background:</strong> In GIF89a, semi-transparent pixels become binary alpha. For best antialiasing, choose a solid background color matching your target site.
                </li>
                <li>
                  <strong className="text-slate-300">File Size Optimization:</strong> Lowering FPS to 15-20 or reducing colors to 128 cuts GIF file weight by up to 50% without noticeable visual loss on vector icons.
                </li>
                <li>
                  <strong className="text-slate-300">Multi-Frame Sequences:</strong> Select multiple SVGs simultaneously in Upload to convert sprite frames or SVG sequences into a seamless loop.
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
