'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { 
  FileImage, Upload, Download, Copy, Check, 
  Sparkles, RefreshCw, Eye, ArrowLeft, Zap, Info, ShieldCheck, Maximize2
} from 'lucide-react';
import { notifyCompleted, notifyCopied, notifyDownloaded, notifyError } from '@/lib/notify';
import { 
  parseSvgDimensions, 
  detectSvgAnimations, 
  convertSvgToGif, 
  applySvgPadding,
  ConversionResult,
  QualityPreset
} from '@/lib/svg-to-gif-engine';

export default function SvgToGifStudio() {
  const [svgInput, setSvgInput] = useState<string>('');
  const [fileName, setFileName] = useState<string>('vector.svg');
  const [fileList, setFileList] = useState<{ name: string; content: string }[]>([]);
  const [inputMode, setInputMode] = useState<'upload' | 'paste'>('upload');
  const [quality, setQuality] = useState<QualityPreset>('high'); // Default to Highest Possible Quality
  const [padding, setPadding] = useState<number>(0.12); // Default to 12% Extra White Space / Margin
  const [bgType, setBgType] = useState<'transparent' | 'white' | 'dark' | 'custom'>('white'); // Default to White
  const [customBgColor, setCustomBgColor] = useState<string>('#ffffff');

  // Conversion & Output State
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [progressPercent, setProgressPercent] = useState<number>(0);
  const [conversionResult, setConversionResult] = useState<ConversionResult | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<'svg' | 'gif'>('svg');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const svgWrapperRef = useRef<HTMLDivElement>(null);

  // Active SVG content
  const activeSvg = useMemo(() => {
    if (fileList.length > 0) return fileList[0].content;
    return svgInput;
  }, [fileList, svgInput]);

  // Active SVG with chosen padding applied for live preview
  const displaySvg = useMemo(() => {
    return applySvgPadding(activeSvg, padding);
  }, [activeSvg, padding]);

  // Detected SVG dimensions & animations
  const svgInfo = useMemo(() => {
    return activeSvg ? parseSvgDimensions(activeSvg) : null;
  }, [activeSvg]);

  const animInfo = useMemo(() => {
    return activeSvg ? detectSvgAnimations(activeSvg) : null;
  }, [activeSvg]);

  const resolvedBgColor = useMemo(() => {
    if (bgType === 'transparent') return 'transparent';
    if (bgType === 'white') return '#ffffff';
    if (bgType === 'dark') return '#0f172a';
    return customBgColor;
  }, [bgType, customBgColor]);

  // Reset conversion when SVG, background, quality, or padding changes
  useEffect(() => {
    setConversionResult(null);
  }, [activeSvg, resolvedBgColor, quality, padding]);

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
            setFileName(loadedFiles[0].name);
            setSvgInput(loadedFiles[0].content);
            notifyCompleted('SVG Loaded', `${loadedFiles[0].name} (${loadedFiles.length} file${loadedFiles.length > 1 ? 's' : ''})`);
          } else {
            notifyError('No valid SVG files detected.');
          }
        }
      };
      reader.readAsText(file);
    });
  };

  // Drag and Drop Handlers
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const files = e.dataTransfer.files;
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
            setFileName(loadedFiles[0].name);
            setSvgInput(loadedFiles[0].content);
            notifyCompleted('SVG Loaded', `${loadedFiles[0].name} (${loadedFiles.length} file${loadedFiles.length > 1 ? 's' : ''})`);
          } else {
            notifyError('No valid SVG file dropped.');
          }
        }
      };
      reader.readAsText(file);
    });
  };

  // Direct GIF Generation & Download Execution
  const handleConvertAndDownload = async () => {
    if (!activeSvg) {
      notifyError('Please upload or paste an SVG first.');
      return;
    }

    setIsProcessing(true);
    setProgressPercent(10);

    try {
      const svgInputs = fileList.length > 1 ? fileList.map((f) => f.content) : [activeSvg];

      const result = await convertSvgToGif(
        svgInputs,
        {
          quality,
          backgroundColor: resolvedBgColor,
          padding
        },
        (p) => {
          setProgressPercent(p.percent);
        }
      );

      setConversionResult(result);
      setActiveTab('gif');

      // Trigger immediate download
      const baseName = fileName.replace(/\.[^/.]+$/, '') || 'vector';
      const outputFilename = `${baseName}.gif`;

      const a = document.createElement('a');
      a.href = result.url;
      a.download = outputFilename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);

      notifyDownloaded(outputFilename);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to convert SVG to GIF.';
      notifyError(message);
    } finally {
      setIsProcessing(false);
      setProgressPercent(0);
    }
  };

  // Copy GIF to Clipboard
  const handleCopyGif = async () => {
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
    <div className="max-w-6xl mx-auto space-y-8 pb-20 px-4">
      {/* Header Card */}
      <Card className="border shadow-xl bg-card overflow-hidden">
        <CardHeader className="bg-gradient-to-r from-pink-600 via-purple-600 to-indigo-700 text-white p-8">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
            <div className="flex items-center gap-4">
              <div className="p-4 bg-white/10 rounded-2xl backdrop-blur-md border border-white/20">
                <FileImage className="w-8 h-8 text-white" />
              </div>
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <Link
                    href="/"
                    className="inline-flex items-center gap-1 text-xs text-white/80 hover:text-white bg-white/10 hover:bg-white/20 px-2 py-0.5 rounded-md transition-colors"
                  >
                    <ArrowLeft className="w-3 h-3" /> Tools
                  </Link>
                  <span className="text-[10px] font-black uppercase tracking-wider bg-white/20 px-2 py-0.5 rounded-full">
                    Offline
                  </span>
                  <span className="text-[10px] font-black uppercase tracking-wider bg-emerald-400/20 text-emerald-200 px-2 py-0.5 rounded-full border border-emerald-400/30">
                    Highest Quality Default
                  </span>
                </div>
                <CardTitle className="text-3xl font-black tracking-tight">
                  SVG to GIF Studio
                </CardTitle>
                <CardDescription className="text-white/80 font-medium">
                  Convert static and animated SVGs into crisp animated GIFs preserving native animations
                </CardDescription>
              </div>
            </div>

            {/* Direct Download Button (Prominent in Header) */}
            {activeSvg && (
              <Button
                onClick={handleConvertAndDownload}
                disabled={isProcessing}
                size="lg"
                className="bg-white hover:bg-slate-100 text-purple-900 font-black shadow-lg rounded-xl flex items-center gap-2 h-12 px-6"
              >
                {isProcessing ? (
                  <>
                    <RefreshCw className="w-5 h-5 animate-spin" />
                    Converting ({progressPercent}%)...
                  </>
                ) : (
                  <>
                    <Download className="w-5 h-5" />
                    Direct Download GIF
                  </>
                )}
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent className="p-6 sm:p-8 space-y-6">
          {/* Main Grid: Upload & Settings (Left) vs Live Preview & Download (Right) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left Column: Upload / Paste & Options (5 Cols) */}
            <div className="lg:col-span-5 space-y-6">
              {/* Input Mode Selector */}
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  SVG Source
                </span>
                <div className="flex bg-muted p-1 rounded-lg border text-xs font-semibold">
                  <button
                    onClick={() => setInputMode('upload')}
                    className={`px-3 py-1 rounded-md transition-all ${
                      inputMode === 'upload'
                        ? 'bg-background text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    Upload File
                  </button>
                  <button
                    onClick={() => setInputMode('paste')}
                    className={`px-3 py-1 rounded-md transition-all ${
                      inputMode === 'paste'
                        ? 'bg-background text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    Paste Code
                  </button>
                </div>
              </div>

              {/* Upload Dropzone */}
              {inputMode === 'upload' && (
                <div
                  onDragOver={handleDragOver}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-border hover:border-purple-500 rounded-2xl p-8 text-center cursor-pointer bg-muted/20 hover:bg-muted/40 transition-all group"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".svg"
                    multiple
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <div className="flex flex-col items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center group-hover:scale-110 transition-transform">
                      <Upload className="w-6 h-6" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-foreground">
                        Click or drag & drop SVG file
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Supports single SVG or multi-frame SVG sequence
                      </p>
                    </div>

                    {fileList.length > 0 && (
                      <div className="mt-2 text-xs text-emerald-600 dark:text-emerald-400 font-semibold bg-emerald-500/10 px-3 py-1 rounded-full border border-emerald-500/20">
                        {fileName} ({fileList.length} file{fileList.length > 1 ? 's' : ''})
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Paste SVG Code */}
              {inputMode === 'paste' && (
                <div className="space-y-2">
                  <Textarea
                    value={svgInput}
                    onChange={(e) => {
                      setSvgInput(e.target.value);
                      setFileList([]);
                      setFileName('pasted-vector.svg');
                    }}
                    placeholder="<svg xmlns='http://www.w3.org/2000/svg' ...>...</svg>"
                    className="h-44 font-mono text-xs bg-muted/20 border-border focus:border-purple-500"
                  />
                </div>
              )}

              {/* Quality Preset Selector (Default Highest Quality) */}
              <div className="p-4 rounded-2xl bg-muted/30 border border-border space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-purple-500" />
                    Download Quality
                  </label>
                  <span className="text-[10px] font-mono text-purple-600 dark:text-purple-400 font-bold bg-purple-500/10 px-2 py-0.5 rounded-full">
                    {quality === 'high' ? '2x Retina (256 Colors)' : quality === 'original' ? '1x Native (256 Colors)' : '0.75x Compact (128 Colors)'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setQuality('high')}
                    className={`h-9 rounded-xl border text-xs font-semibold flex items-center justify-center transition-all ${
                      quality === 'high'
                        ? 'border-purple-500 bg-purple-500/10 text-purple-600 dark:text-purple-400 shadow-sm font-bold'
                        : 'border-border bg-background text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    Highest (2x)
                  </button>

                  <button
                    type="button"
                    onClick={() => setQuality('original')}
                    className={`h-9 rounded-xl border text-xs font-semibold flex items-center justify-center transition-all ${
                      quality === 'original'
                        ? 'border-purple-500 bg-purple-500/10 text-purple-600 dark:text-purple-400 shadow-sm font-bold'
                        : 'border-border bg-background text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    Original (1x)
                  </button>

                  <button
                    type="button"
                    onClick={() => setQuality('compact')}
                    className={`h-9 rounded-xl border text-xs font-semibold flex items-center justify-center transition-all ${
                      quality === 'compact'
                        ? 'border-purple-500 bg-purple-500/10 text-purple-600 dark:text-purple-400 shadow-sm font-bold'
                        : 'border-border bg-background text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    Compact
                  </button>
                </div>
              </div>

              {/* Extra Margin / White Space Option */}
              <div className="p-4 rounded-2xl bg-muted/30 border border-border space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                    <Maximize2 className="w-3.5 h-3.5 text-purple-500" />
                    White Space / Margin
                  </label>
                  <span className="text-[10px] font-mono text-purple-600 dark:text-purple-400 font-bold bg-purple-500/10 px-2 py-0.5 rounded-full">
                    {padding === 0 ? 'Flush (0%)' : `${Math.round(padding * 100)}% Margin`}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => setPadding(0)}
                    className={`h-9 rounded-xl border text-xs font-semibold flex items-center justify-center transition-all ${
                      padding === 0
                        ? 'border-purple-500 bg-purple-500/10 text-purple-600 dark:text-purple-400 shadow-sm font-bold'
                        : 'border-border bg-background text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    0% Flush
                  </button>
                  <button
                    type="button"
                    onClick={() => setPadding(0.06)}
                    className={`h-9 rounded-xl border text-xs font-semibold flex items-center justify-center transition-all ${
                      padding === 0.06
                        ? 'border-purple-500 bg-purple-500/10 text-purple-600 dark:text-purple-400 shadow-sm font-bold'
                        : 'border-border bg-background text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    6% Tight
                  </button>
                  <button
                    type="button"
                    onClick={() => setPadding(0.12)}
                    className={`h-9 rounded-xl border text-xs font-semibold flex items-center justify-center transition-all ${
                      padding === 0.12
                        ? 'border-purple-500 bg-purple-500/10 text-purple-600 dark:text-purple-400 shadow-sm font-bold'
                        : 'border-border bg-background text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    12% Normal
                  </button>
                  <button
                    type="button"
                    onClick={() => setPadding(0.20)}
                    className={`h-9 rounded-xl border text-xs font-semibold flex items-center justify-center transition-all ${
                      padding === 0.20
                        ? 'border-purple-500 bg-purple-500/10 text-purple-600 dark:text-purple-400 shadow-sm font-bold'
                        : 'border-border bg-background text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    20% Wide
                  </button>
                </div>
              </div>

              {/* Background Color Option */}
              <div className="p-4 rounded-2xl bg-muted/30 border border-border space-y-3">
                <label className="text-xs font-bold text-foreground block">
                  Background Fill
                </label>
                <div className="grid grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => setBgType('transparent')}
                    className={`h-9 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                      bgType === 'transparent'
                        ? 'border-purple-500 bg-purple-500/10 text-purple-600 dark:text-purple-400 shadow-sm'
                        : 'border-border bg-background text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <span className="w-3 h-3 rounded-full border bg-[linear-gradient(45deg,#ccc_25%,transparent_25%),linear-gradient(-45deg,#ccc_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#ccc_75%),linear-gradient(-45deg,transparent_75%,#ccc_75%)] bg-[size:6px_6px]" />
                    Alpha
                  </button>

                  <button
                    type="button"
                    onClick={() => setBgType('white')}
                    className={`h-9 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                      bgType === 'white'
                        ? 'border-purple-500 bg-purple-500/10 text-purple-600 dark:text-purple-400 shadow-sm'
                        : 'border-border bg-background text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <span className="w-3 h-3 rounded-full bg-white border" />
                    White
                  </button>

                  <button
                    type="button"
                    onClick={() => setBgType('dark')}
                    className={`h-9 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                      bgType === 'dark'
                        ? 'border-purple-500 bg-purple-500/10 text-purple-600 dark:text-purple-400 shadow-sm'
                        : 'border-border bg-background text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <span className="w-3 h-3 rounded-full bg-slate-900 border" />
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
                      className="w-full h-9 rounded-xl cursor-pointer bg-background border border-border p-1"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Use Alpha for web transparency or White to preserve edge smoothing.
                </p>
              </div>

              {/* Vector Info Badge */}
              {activeSvg && svgInfo && (
                <div className="p-4 rounded-2xl bg-muted/20 border border-border space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Dimensions:</span>
                    <span className="font-mono font-bold text-foreground">
                      {svgInfo.width} × {svgInfo.height} px
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Animation:</span>
                    <span className="font-semibold text-purple-600 dark:text-purple-400 flex items-center gap-1">
                      {animInfo?.hasAnimation ? (
                        <>
                          <Zap className="w-3.5 h-3.5 fill-current" />
                          {animInfo.hasSmil ? 'Native SMIL' : 'CSS Keyframes'} (~{animInfo.detectedDuration.toFixed(1)}s)
                        </>
                      ) : fileList.length > 1 ? (
                        <>Sequence ({fileList.length} frames)</>
                      ) : (
                        'Static Vector'
                      )}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Right Column: Live SVG & Output Preview (7 Cols) */}
            <div className="lg:col-span-7 space-y-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <Eye className="w-4 h-4 text-purple-500" />
                    Preview
                  </span>
                  {conversionResult && (
                    <div className="flex bg-muted p-0.5 rounded-lg border text-[11px] font-semibold">
                      <button
                        type="button"
                        onClick={() => setActiveTab('svg')}
                        className={`px-2.5 py-0.5 rounded-md transition-all ${
                          activeTab === 'svg'
                            ? 'bg-background text-foreground shadow-sm font-bold'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        Live SVG
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('gif')}
                        className={`px-2.5 py-0.5 rounded-md transition-all ${
                          activeTab === 'gif'
                            ? 'bg-background text-foreground shadow-sm font-bold'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        Converted GIF
                      </button>
                    </div>
                  )}
                </div>
                {conversionResult && (
                  <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2.5 py-0.5 rounded-full border border-emerald-500/20">
                    {(conversionResult.size / 1024).toFixed(1)} KB GIF
                  </span>
                )}
              </div>

              {/* Preview Canvas Card */}
              <div
                className={`w-full aspect-video sm:aspect-square max-h-[420px] rounded-2xl flex items-center justify-center p-6 border shadow-inner relative overflow-hidden ${
                  bgType === 'transparent'
                    ? 'bg-[linear-gradient(45deg,#e2e8f0_25%,transparent_25%),linear-gradient(-45deg,#e2e8f0_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#e2e8f0_75%),linear-gradient(-45deg,transparent_75%,#e2e8f0_75%)] dark:bg-[linear-gradient(45deg,#1e293b_25%,transparent_25%),linear-gradient(-45deg,#1e293b_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#1e293b_75%),linear-gradient(-45deg,transparent_75%,#1e293b_75%)] bg-[size:16px_16px] bg-slate-100 dark:bg-slate-950'
                    : ''
                }`}
                style={{
                  backgroundColor: bgType !== 'transparent' ? resolvedBgColor : undefined
                }}
              >
                {activeSvg ? (
                  <>
                    {/* Live SVG container with dynamic margin */}
                    <div
                      ref={svgWrapperRef}
                      dangerouslySetInnerHTML={{ __html: displaySvg }}
                      style={{
                        position: conversionResult && activeTab === 'gif' ? 'absolute' : 'relative',
                        opacity: conversionResult && activeTab === 'gif' ? 0 : 1,
                        pointerEvents: conversionResult && activeTab === 'gif' ? 'none' : 'auto',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: 0,
                        margin: 0
                      }}
                      className="max-w-full max-h-full flex items-center justify-center [&>svg]:max-w-full [&>svg]:max-h-full drop-shadow-sm"
                    />

                    {/* Rendered GIF Preview */}
                    {conversionResult && activeTab === 'gif' && (
                      <img
                        src={conversionResult.url}
                        alt="Generated GIF Preview"
                        className="max-w-full max-h-full object-contain drop-shadow-md rounded-lg"
                      />
                    )}
                  </>
                ) : (
                  <div className="text-center space-y-2 p-6">
                    <FileImage className="w-12 h-12 text-muted-foreground mx-auto stroke-1" />
                    <p className="text-sm font-bold text-foreground">
                      No SVG uploaded yet
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Upload or paste an SVG file to see the live animation and convert to GIF
                    </p>
                  </div>
                )}
              </div>

              {/* Bottom Action Bar */}
              {activeSvg && (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row gap-3">
                    <Button
                      onClick={handleConvertAndDownload}
                      disabled={isProcessing}
                      size="lg"
                      className="flex-1 h-12 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-xl shadow-lg shadow-purple-500/20 flex items-center justify-center gap-2"
                    >
                      {isProcessing ? (
                        <>
                          <RefreshCw className="w-5 h-5 animate-spin" />
                          Converting ({progressPercent}%)...
                        </>
                      ) : (
                        <>
                          <Download className="w-5 h-5" />
                          Direct Download GIF
                        </>
                      )}
                    </Button>

                    {conversionResult && (
                      <Button
                        onClick={handleCopyGif}
                        variant="outline"
                        className="h-12 px-5 border-border rounded-xl font-bold flex items-center gap-2"
                      >
                        {copied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                        {copied ? 'Copied' : 'Copy GIF'}
                      </Button>
                    )}
                  </div>

                  {/* Converted Stats Details */}
                  {conversionResult && (
                    <div className="grid grid-cols-3 gap-3 p-4 rounded-2xl bg-muted/30 border border-border text-center text-xs">
                      <div>
                        <div className="text-[10px] text-muted-foreground uppercase font-bold">File Size</div>
                        <div className="font-mono font-bold text-foreground">
                          {(conversionResult.size / 1024).toFixed(1)} KB
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-muted-foreground uppercase font-bold">Resolution</div>
                        <div className="font-mono font-bold text-foreground">
                          {conversionResult.width} × {conversionResult.height}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-muted-foreground uppercase font-bold">Frames</div>
                        <div className="font-mono font-bold text-foreground">
                          {conversionResult.totalFrames} frame{conversionResult.totalFrames > 1 ? 's' : ''}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
