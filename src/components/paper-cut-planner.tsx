'use client';

import React, { useState, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Scissors, Layers, Ruler, Printer, BookOpen, 
  Sparkles, Copy, Check, AlertCircle, ArrowRight, 
  RotateCw, RefreshCw, Download, Calculator, CheckCircle2
} from 'lucide-react';
import { notifyCopied, notifyCompleted } from '@/lib/notify';

// Sheet Size Presets
interface SheetPreset {
  name: string;
  wInch: number;
  hInch: number;
  wMm: number;
  hMm: number;
  desc: string;
}

const MOTHER_SHEETS: SheetPreset[] = [
  { name: '20 × 30 inch (Double Crown)', wInch: 20, hInch: 30, wMm: 508, hMm: 762, desc: 'Standard bill book & offset paper sheet' },
  { name: '18 × 23 inch (Crown / Demy)', wInch: 18, hInch: 23, wMm: 457, hMm: 584, desc: 'Common notebook & letterhead sheet' },
  { name: '23 × 36 inch (Double Demy)', wInch: 23, hInch: 36, wMm: 584, hMm: 914, desc: 'Large publication & register sheet' },
  { name: '25 × 36 inch', wInch: 25, hInch: 36, wMm: 635, hMm: 914, desc: 'Packaging & commercial print sheet' },
  { name: '17 × 27 inch (Royal)', wInch: 17, hInch: 27, wMm: 432, hMm: 686, desc: 'Certificates & ledger sheet' },
  { name: '30 × 40 inch (Quad Crown)', wInch: 30, hInch: 40, wMm: 762, hMm: 1016, desc: 'Extra large flex & heavy board sheet' },
];

interface CutPreset {
  name: string;
  wMm: number;
  hMm: number;
  part: string;
  desc: string;
}

const BILL_BOOK_CUTS: CutPreset[] = [
  { name: '4th Part Crown (1/4 Demy)', wMm: 221, hMm: 275, part: '4th', desc: 'Standard A4-equivalent bill book size' },
  { name: '6th Part Crown (1/6 Demy)', wMm: 181, hMm: 221, part: '6th', desc: 'Popular receipt & cash memo voucher' },
  { name: '5th Part Crown (Strip / 5-up)', wMm: 152, hMm: 254, part: '5th', desc: 'Long delivery challan / gate pass format' },
  { name: '8th Part Crown (1/8 Demy)', wMm: 138, hMm: 181, part: '8th', desc: 'Pocket receipt & counter slip book' },
  { name: '10th Part Crown (1/10 Demy)', wMm: 101, hMm: 254, part: '10th', desc: 'Narrow token, bus ticket, slip format' },
  { name: '12th Part Crown (1/12 Demy)', wMm: 127, hMm: 170, part: '12th', desc: 'Compact pocket invoice & token book' },
  { name: 'A4 Standard (Office)', wMm: 210, hMm: 297, part: 'Custom', desc: 'Standard international letter / invoice' },
  { name: 'A5 Standard (Half Letter)', wMm: 148, hMm: 210, part: 'Custom', desc: 'Standard prescription & memo pad' },
];

interface Piece {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  isRotated: boolean;
}

interface LayoutResult {
  id: string;
  title: string;
  pieces: Piece[];
  count: number;
  usedArea: number;
  wasteArea: number;
  efficiency: number;
  offcutWidth: number;
  offcutHeight: number;
  operatorCutSteps: string[];
}

export default function PaperCutPlanner() {
  // Mother Sheet Dimensions (in mm)
  const [sheetW, setSheetW] = useState<number>(508); // 20 inch
  const [sheetH, setSheetH] = useState<number>(762); // 30 inch
  const [sheetUnit, setSheetUnit] = useState<'inch' | 'mm'>('inch');

  // Child Cut Dimensions (in mm)
  const [cutW, setCutW] = useState<number>(221);
  const [cutH, setCutH] = useState<number>(275);
  const [cutPartName, setCutPartName] = useState<string>('4th');

  // Margins & Gripper Allowance
  const [bindingSpine, setBindingSpine] = useState<number>(0); // mm added for perforation/staple margin
  const [bleedTrim, setBleedTrim] = useState<number>(0); // mm blade trim

  // Active Layout View Tab
  const [selectedLayoutId, setSelectedLayoutId] = useState<string>('optimal');

  // Production Job Calculator State
  const [booksNeeded, setBooksNeeded] = useState<number>(50);
  const [leavesPerBook, setLeavesPerBook] = useState<number>(100); // 100 sets (or 100 leaves)
  const [gsm, setGsm] = useState<number>(58); // 58 GSM Maplitho

  // Effective child sizes with margins
  const effW = useMemo(() => cutW + bindingSpine + bleedTrim, [cutW, bindingSpine, bleedTrim]);
  const effH = useMemo(() => cutH + bleedTrim, [cutH, bleedTrim]);

  // Compute Layout Options (Guillotine Cuts)
  const layouts = useMemo<Record<string, LayoutResult>>(() => {
    const W = Math.max(10, sheetW);
    const H = Math.max(10, sheetH);
    const totalSheetArea = W * H;

    // --- Layout 1: Normal (Portrait) ---
    const cols1 = Math.floor(W / effW);
    const rows1 = Math.floor(H / effH);
    const count1 = cols1 * rows1;
    const pieces1: Piece[] = [];
    let pId1 = 1;
    for (let r = 0; r < rows1; r++) {
      for (let c = 0; c < cols1; c++) {
        pieces1.push({
          id: pId1++,
          x: c * effW,
          y: r * effH,
          w: cutW,
          h: cutH,
          isRotated: false,
        });
      }
    }
    const used1 = count1 * cutW * cutH;
    const waste1 = totalSheetArea - used1;
    const eff1 = totalSheetArea > 0 ? (used1 / totalSheetArea) * 100 : 0;
    const offcutW1 = Math.max(0, W - cols1 * effW);
    const offcutH1 = Math.max(0, H - rows1 * effH);

    const steps1 = [
      `1. Set guillotine backgauge to ${(rows1 * effH).toFixed(0)} mm (${((rows1 * effH) / 25.4).toFixed(2)}") to trim excess sheet length.`,
      `2. Sub-divide length: Cut at intervals of ${effH.toFixed(0)} mm (${(effH / 25.4).toFixed(2)}") to create ${rows1} horizontal strips.`,
      `3. Turn the stack 90°. Set backgauge and cut at intervals of ${effW.toFixed(0)} mm (${(effW / 25.4).toFixed(2)}") across each strip.`,
      `Result: ${count1} identical ${cutW} × ${cutH} mm bill book blocks with ${offcutW1.toFixed(0)} mm offcut edge.`,
    ];

    // --- Layout 2: Rotated 90° (Landscape) ---
    const cols2 = Math.floor(W / effH);
    const rows2 = Math.floor(H / effW);
    const count2 = cols2 * rows2;
    const pieces2: Piece[] = [];
    let pId2 = 1;
    for (let r = 0; r < rows2; r++) {
      for (let c = 0; c < cols2; c++) {
        pieces2.push({
          id: pId2++,
          x: c * effH,
          y: r * effW,
          w: cutH,
          h: cutW,
          isRotated: true,
        });
      }
    }
    const used2 = count2 * cutW * cutH;
    const waste2 = totalSheetArea - used2;
    const eff2 = totalSheetArea > 0 ? (used2 / totalSheetArea) * 100 : 0;
    const offcutW2 = Math.max(0, W - cols2 * effH);
    const offcutH2 = Math.max(0, H - rows2 * effW);

    const steps2 = [
      `1. Set guillotine backgauge to ${(rows2 * effW).toFixed(0)} mm (${((rows2 * effW) / 25.4).toFixed(2)}") to trim primary sheet length.`,
      `2. Cut length into ${rows2} strips of ${effW.toFixed(0)} mm (${(effW / 25.4).toFixed(2)}").`,
      `3. Turn the stack 90° and cut each strip at ${effH.toFixed(0)} mm (${(effH / 25.4).toFixed(2)}") intervals.`,
      `Result: ${count2} rotated blocks (${cutH} × ${cutW} mm) with ${offcutW2.toFixed(0)} mm side offcut.`,
    ];

    // --- Layout 3: Hybrid Combination (Main Block + Rotated Remainder Strip) ---
    // Try primary block of Layout 1 + extra from bottom or side
    let hybridPieces: Piece[] = [...pieces1];
    let hybridCount = count1;
    let hybridType = 'none';

    // Can remaining bottom strip fit rotated pieces?
    const bottomRemH = H - rows1 * effH;
    const bottomRotCols = Math.floor(W / effH);
    const bottomRotRows = Math.floor(bottomRemH / effW);
    const bottomExtra = bottomRotCols * bottomRotRows;

    // Can remaining side strip fit rotated pieces?
    const sideRemW = W - cols1 * effW;
    const sideRotCols = Math.floor(sideRemW / effH);
    const sideRotRows = Math.floor(H / effW);
    const sideExtra = sideRotCols * sideRotRows;

    if (bottomExtra > 0 && bottomExtra >= sideExtra) {
      hybridType = 'bottom';
      let pH = hybridCount + 1;
      for (let r = 0; r < bottomRotRows; r++) {
        for (let c = 0; c < bottomRotCols; c++) {
          hybridPieces.push({
            id: pH++,
            x: c * effH,
            y: rows1 * effH + r * effW,
            w: cutH,
            h: cutW,
            isRotated: true,
          });
        }
      }
      hybridCount += bottomExtra;
    } else if (sideExtra > 0) {
      hybridType = 'side';
      let pH = hybridCount + 1;
      for (let r = 0; r < sideRotRows; r++) {
        for (let c = 0; c < sideRotCols; c++) {
          hybridPieces.push({
            id: pH++,
            x: cols1 * effW + c * effH,
            y: r * effW,
            w: cutH,
            h: cutW,
            isRotated: true,
          });
        }
      }
      hybridCount += sideExtra;
    }

    const used3 = hybridCount * cutW * cutH;
    const waste3 = totalSheetArea - used3;
    const eff3 = totalSheetArea > 0 ? (used3 / totalSheetArea) * 100 : 0;

    const steps3 = [
      `1. First Cut (Primary Separation): Divide the sheet into Main Block (${cols1 * effW} × ${rows1 * effH} mm) and Remainder Strip.`,
      `2. Cut the Main Block into ${count1} regular blocks (${cols1} × ${rows1}).`,
      `3. Take the Remainder Strip and cut ${hybridCount - count1} rotated pieces along its available length.`,
      `Result: ${hybridCount} Total Pieces (${count1} Normal + ${hybridCount - count1} Rotated Combination).`,
    ];

    return {
      normal: {
        id: 'normal',
        title: `Straight Layout (${cols1} × ${rows1})`,
        pieces: pieces1,
        count: count1,
        usedArea: used1,
        wasteArea: waste1,
        efficiency: eff1,
        offcutWidth: offcutW1,
        offcutHeight: offcutH1,
        operatorCutSteps: steps1,
      },
      rotated: {
        id: 'rotated',
        title: `Rotated Layout (${cols2} × ${rows2})`,
        pieces: pieces2,
        count: count2,
        usedArea: used2,
        wasteArea: waste2,
        efficiency: eff2,
        offcutWidth: offcutW2,
        offcutHeight: offcutH2,
        operatorCutSteps: steps2,
      },
      hybrid: {
        id: 'hybrid',
        title: `Combination L-Cut (${hybridCount} Up)`,
        pieces: hybridPieces,
        count: hybridCount,
        usedArea: used3,
        wasteArea: waste3,
        efficiency: eff3,
        offcutWidth: 0,
        offcutHeight: 0,
        operatorCutSteps: steps3,
      },
    };
  }, [sheetW, sheetH, effW, effH, cutW, cutH]);

  // Determine Best / Optimal Layout
  const bestLayout = useMemo(() => {
    const list = [layouts.normal, layouts.rotated, layouts.hybrid];
    // Sort descending by count, then by efficiency
    list.sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return b.efficiency - a.efficiency;
    });
    return list[0];
  }, [layouts]);

  // Active Layout displayed on visual canvas
  const activeLayout = selectedLayoutId === 'optimal' ? bestLayout : layouts[selectedLayoutId] || bestLayout;

  // Production Calculations
  const productionStats = useMemo(() => {
    const totalLeaves = booksNeeded * leavesPerBook;
    const yieldPerSheet = activeLayout.count > 0 ? activeLayout.count : 1;
    const parentSheetsNeeded = Math.ceil(totalLeaves / yieldPerSheet);
    const reamsNeeded = Math.ceil((parentSheetsNeeded / 500) * 10) / 10;
    
    // Weight calculation: (W_inches * H_inches * GSM) / 3100 = Weight of 500 sheets (1 Ream) in KG
    const wIn = sheetW / 25.4;
    const hIn = sheetH / 25.4;
    const reamWeightKg = (wIn * hIn * gsm) / 3100;
    const totalWeightKg = Math.round(reamsNeeded * reamWeightKg * 10) / 10;

    return {
      totalLeaves,
      yieldPerSheet,
      parentSheetsNeeded,
      reamsNeeded,
      reamWeightKg: Math.round(reamWeightKg * 100) / 100,
      totalWeightKg,
    };
  }, [booksNeeded, leavesPerBook, activeLayout.count, sheetW, sheetH, gsm]);

  // Handle Preset Selectors
  const selectMotherPreset = (preset: SheetPreset) => {
    setSheetW(preset.wMm);
    setSheetH(preset.hMm);
  };

  const selectCutPreset = (preset: CutPreset) => {
    setCutW(preset.wMm);
    setCutH(preset.hMm);
    setCutPartName(preset.part);
    notifyCompleted('Preset Loaded', `${preset.name} (${preset.wMm} × ${preset.hMm} mm)`);
  };

  const copyOperatorGuide = () => {
    const guideText = `==============================
GUILLOTINE PAPER CUTTING INSTRUCTIONS
Sheet: ${sheetW} × ${sheetH} mm (${(sheetW / 25.4).toFixed(1)}" × ${(sheetH / 25.4).toFixed(1)}")
Target Cut: ${cutW} × ${cutH} mm (${cutPartName} Part Bill Book)
Yield: ${activeLayout.count} Pieces / Sheet (Efficiency: ${activeLayout.efficiency.toFixed(1)}%)
==============================
CUTTING STEPS:
${activeLayout.operatorCutSteps.map((s, i) => `${s}`).join('\n')}

PRODUCTION ESTIMATE:
Job: ${booksNeeded} Books (${leavesPerBook} leaves/book = ${productionStats.totalLeaves.toLocaleString()} leaves)
Mother Sheets Required: ${productionStats.parentSheetsNeeded.toLocaleString()} Sheets (${productionStats.reamsNeeded} Reams)
Estimated Paper Weight: ${productionStats.totalWeightKg} kg
==============================`;
    navigator.clipboard.writeText(guideText);
    notifyCopied('Operator Cutting Instructions');
  };

  return (
    <div className="max-w-7xl mx-auto space-y-8 pb-20 px-4 font-sans">
      {/* Header */}
      <Card className="border shadow-xl bg-card overflow-hidden">
        <CardHeader className="bg-gradient-to-r from-blue-900 via-indigo-950 to-slate-900 text-white p-8">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
            <div className="flex items-center gap-4">
              <div className="p-4 bg-white/10 rounded-2xl backdrop-blur-md border border-white/20">
                <Scissors className="w-8 h-8 text-white" />
              </div>
              <div>
                <CardTitle className="text-3xl font-black tracking-tight flex items-center gap-3">
                  <span>Paper Cutting & Bill Book Imposition Optimizer</span>
                  <span className="text-xs font-bold uppercase tracking-widest bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-3 py-1 rounded-full">
                    Print Shop Ready
                  </span>
                </CardTitle>
                <CardDescription className="text-white/75 font-semibold mt-1">
                  Find the maximum yield and easiest guillotine cut sequences for 20×30&quot; sheets, 4th/5th/6th part bill books, and offset jobs.
                </CardDescription>
              </div>
            </div>

            <Button
              onClick={copyOperatorGuide}
              className="bg-white text-slate-900 hover:bg-white/90 font-black shadow-lg gap-2 h-11 px-5 rounded-xl text-xs"
            >
              <Copy className="w-4 h-4" /> Copy Cutting Guide
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-8 space-y-8">
          {/* Quick Presets Row for User's exact request */}
          <div className="p-5 rounded-2xl bg-primary/5 border-2 border-primary/20 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-primary flex items-center gap-2">
                <Sparkles className="w-4 h-4" /> Quick Bill Book Part Presets (20 × 30 Sheet)
              </span>
              <span className="text-[11px] font-bold text-muted-foreground">
                Double Crown (508 × 762 mm)
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {BILL_BOOK_CUTS.map((cut) => {
                const isSelected = cutW === cut.wMm && cutH === cut.hMm;
                return (
                  <button
                    key={cut.name}
                    onClick={() => selectCutPreset(cut)}
                    className={`p-3 rounded-xl border text-left transition-all flex flex-col justify-between ${
                      isSelected
                        ? 'bg-primary text-primary-foreground border-primary shadow-md scale-[1.02]'
                        : 'bg-card hover:bg-muted/60 text-foreground border-border'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-black truncate">{cut.part} Part</div>
                      <div className="text-[10px] font-mono opacity-85 mt-0.5">{cut.wMm} × {cut.hMm} mm</div>
                    </div>
                    <div className="text-[9px] opacity-75 mt-2 line-clamp-1">{cut.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left Column: Dimensions & Machine Setup */}
            <div className="lg:col-span-5 space-y-6">
              {/* Mother Sheet Controls */}
              <div className="border rounded-2xl p-5 bg-card/60 space-y-4">
                <div className="flex justify-between items-center">
                  <div className="text-xs font-black uppercase tracking-wider text-primary flex items-center gap-2">
                    <Layers className="w-4 h-4" /> Parent / Mother Sheet Size
                  </div>
                  <div className="flex text-[10px] font-bold bg-muted rounded-lg p-0.5 border">
                    <button
                      onClick={() => setSheetUnit('inch')}
                      className={`px-2.5 py-1 rounded-md transition-all ${sheetUnit === 'inch' ? 'bg-primary text-primary-foreground font-black' : 'text-muted-foreground'}`}
                    >
                      Inches
                    </button>
                    <button
                      onClick={() => setSheetUnit('mm')}
                      className={`px-2.5 py-1 rounded-md transition-all ${sheetUnit === 'mm' ? 'bg-primary text-primary-foreground font-black' : 'text-muted-foreground'}`}
                    >
                      MM
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                      Width ({sheetUnit === 'inch' ? 'Inches' : 'mm'})
                    </label>
                    <Input
                      type="number"
                      value={sheetUnit === 'inch' ? Math.round((sheetW / 25.4) * 10) / 10 : sheetW}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value) || 0;
                        setSheetW(sheetUnit === 'inch' ? Math.round(val * 25.4) : val);
                      }}
                      className="font-mono text-sm font-bold h-10 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                      Length ({sheetUnit === 'inch' ? 'Inches' : 'mm'})
                    </label>
                    <Input
                      type="number"
                      value={sheetUnit === 'inch' ? Math.round((sheetH / 25.4) * 10) / 10 : sheetH}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value) || 0;
                        setSheetH(sheetUnit === 'inch' ? Math.round(val * 25.4) : val);
                      }}
                      className="font-mono text-sm font-bold h-10 rounded-xl"
                    />
                  </div>
                </div>

                <div className="text-[10px] text-muted-foreground font-mono flex justify-between pt-1">
                  <span>Current: {sheetW} × {sheetH} mm</span>
                  <span>({(sheetW / 25.4).toFixed(1)}&quot; × {(sheetH / 25.4).toFixed(1)}&quot;)</span>
                </div>
              </div>

              {/* Target Cut Dimensions */}
              <div className="border rounded-2xl p-5 bg-card/60 space-y-4">
                <div className="text-xs font-black uppercase tracking-wider text-primary flex items-center gap-2">
                  <Ruler className="w-4 h-4" /> Target Child Size (Bill Book Finish)
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                      Width (mm)
                    </label>
                    <Input
                      type="number"
                      value={cutW}
                      onChange={(e) => setCutW(parseFloat(e.target.value) || 0)}
                      className="font-mono text-sm font-bold h-10 rounded-xl"
                    />
                    <span className="text-[10px] text-muted-foreground font-mono">
                      {(cutW / 25.4).toFixed(2)} inches
                    </span>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                      Length / Height (mm)
                    </label>
                    <Input
                      type="number"
                      value={cutH}
                      onChange={(e) => setCutH(parseFloat(e.target.value) || 0)}
                      className="font-mono text-sm font-bold h-10 rounded-xl"
                    />
                    <span className="text-[10px] text-muted-foreground font-mono">
                      {(cutH / 25.4).toFixed(2)} inches
                    </span>
                  </div>
                </div>

                {/* Binding Spine & Blade Kerf */}
                <div className="pt-3 border-t space-y-3">
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs font-bold">
                      <span>Binding / Perforation Margin (Gutter)</span>
                      <span className="font-mono">{bindingSpine} mm</span>
                    </div>
                    <Slider
                      value={[bindingSpine]}
                      min={0}
                      max={25}
                      step={1}
                      onValueChange={([v]) => setBindingSpine(v)}
                    />
                    <span className="text-[10px] text-muted-foreground block">
                      Extra space on spine edge for staples, perforation strip, or gum pad.
                    </span>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-xs font-bold">
                      <span>Cutter Blade Trim / Kerf</span>
                      <span className="font-mono">{bleedTrim} mm</span>
                    </div>
                    <Slider
                      value={[bleedTrim]}
                      min={0}
                      max={6}
                      step={1}
                      onValueChange={([v]) => setBleedTrim(v)}
                    />
                  </div>
                </div>
              </div>

              {/* Job Quantity & Paper Order Calculator */}
              <div className="border rounded-2xl p-5 bg-card/60 space-y-4">
                <div className="text-xs font-black uppercase tracking-wider text-primary flex items-center gap-2">
                  <Calculator className="w-4 h-4" /> Production & Paper Requirement
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                      Total Bill Books Needed
                    </label>
                    <Input
                      type="number"
                      value={booksNeeded}
                      onChange={(e) => setBooksNeeded(parseInt(e.target.value) || 1)}
                      className="font-mono text-sm font-bold h-10 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                      Leaves per Book
                    </label>
                    <Input
                      type="number"
                      value={leavesPerBook}
                      onChange={(e) => setLeavesPerBook(parseInt(e.target.value) || 1)}
                      className="font-mono text-sm font-bold h-10 rounded-xl"
                    />
                  </div>
                </div>

                {/* Production Stats Summary */}
                <div className="grid grid-cols-3 gap-2 pt-2 border-t text-center">
                  <div className="p-2.5 rounded-xl bg-muted/40 border">
                    <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground block">Total Leaves</span>
                    <span className="text-sm font-black font-mono text-foreground">{productionStats.totalLeaves.toLocaleString()}</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-primary/10 border border-primary/20">
                    <span className="text-[10px] font-black uppercase tracking-wider text-primary block">Mother Sheets</span>
                    <span className="text-sm font-black font-mono text-primary">{productionStats.parentSheetsNeeded.toLocaleString()}</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                    <span className="text-[10px] font-black uppercase tracking-wider text-emerald-600 block">Reams (500s)</span>
                    <span className="text-sm font-black font-mono text-emerald-700 dark:text-emerald-300">{productionStats.reamsNeeded}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Visual Sheet Layout & Guillotine Sequence */}
            <div className="lg:col-span-7 space-y-6">
              {/* Layout Switcher Tabs */}
              <div className="flex flex-wrap gap-2 p-1.5 bg-muted/50 rounded-2xl border">
                <button
                  onClick={() => setSelectedLayoutId('optimal')}
                  className={`flex-1 min-w-[120px] py-2 px-3 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
                    selectedLayoutId === 'optimal'
                      ? 'bg-primary text-primary-foreground shadow-md'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" /> Best Yield ({bestLayout.count} Up)
                </button>
                <button
                  onClick={() => setSelectedLayoutId('normal')}
                  className={`flex-1 min-w-[100px] py-2 px-3 rounded-xl text-xs font-bold transition-all ${
                    selectedLayoutId === 'normal'
                      ? 'bg-primary text-primary-foreground shadow-md font-black'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Straight ({layouts.normal.count} Up)
                </button>
                <button
                  onClick={() => setSelectedLayoutId('rotated')}
                  className={`flex-1 min-w-[100px] py-2 px-3 rounded-xl text-xs font-bold transition-all ${
                    selectedLayoutId === 'rotated'
                      ? 'bg-primary text-primary-foreground shadow-md font-black'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Rotated 90° ({layouts.rotated.count} Up)
                </button>
                {layouts.hybrid.count > layouts.normal.count && (
                  <button
                    onClick={() => setSelectedLayoutId('hybrid')}
                    className={`flex-1 min-w-[120px] py-2 px-3 rounded-xl text-xs font-bold transition-all ${
                      selectedLayoutId === 'hybrid'
                        ? 'bg-primary text-primary-foreground shadow-md font-black'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    L-Cut Hybrid ({layouts.hybrid.count} Up)
                  </button>
                )}
              </div>

              {/* Best Yield Alert Banner */}
              <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between text-emerald-800 dark:text-emerald-200">
                <div className="flex items-center gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
                  <div>
                    <div className="text-xs font-black tracking-wide">
                      Optimal Plan: {bestLayout.count} Pieces per Sheet ({bestLayout.title})
                    </div>
                    <div className="text-[11px] opacity-90 mt-0.5">
                      {bestLayout.efficiency.toFixed(1)}% paper utilization • {((sheetW * sheetH - bestLayout.usedArea) / (sheetW * sheetH) * 100).toFixed(1)}% trim waste
                    </div>
                  </div>
                </div>

                {/* Direct user insight badges */}
                {cutPartName === '6th' && bestLayout.count === 8 && (
                  <div className="bg-emerald-600 text-white font-black text-[10px] uppercase px-3 py-1.5 rounded-full shadow-sm">
                    +2 Extra Books (+33% Yield)
                  </div>
                )}
                {cutPartName === '4th' && (
                  <div className="bg-blue-600 text-white font-black text-[10px] uppercase px-3 py-1.5 rounded-full shadow-sm">
                    4-Up Quarter Cut
                  </div>
                )}
              </div>

              {/* Visual Sheet Canvas (SVG Layout Diagram) */}
              <div className="border-2 rounded-2xl p-6 bg-white dark:bg-slate-950 space-y-4 shadow-sm">
                <div className="flex justify-between items-center text-xs font-black uppercase tracking-wider text-muted-foreground">
                  <span>Sheet Visual Layout Map</span>
                  <span className="font-mono">
                    {sheetW} × {sheetH} mm ({activeLayout.count} Pieces Placed)
                  </span>
                </div>

                <div className="w-full flex items-center justify-center p-2 bg-slate-100 dark:bg-slate-900 rounded-xl overflow-hidden min-h-[340px]">
                  {/* SVG Canvas preserving exact sheet aspect ratio */}
                  <svg
                    viewBox={`0 0 ${sheetW} ${sheetH}`}
                    className="max-h-[380px] max-w-full drop-shadow-md border border-slate-300 dark:border-slate-800 rounded bg-amber-50/50 dark:bg-slate-900"
                    style={{ aspectRatio: `${sheetW} / ${sheetH}` }}
                  >
                    {/* Background Pattern for Waste/Offcut Areas */}
                    <defs>
                      <pattern id="wastePattern" width="12" height="12" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
                        <line x1="0" y1="0" x2="0" y2="12" stroke="#cbd5e1" strokeWidth="2" />
                      </pattern>
                    </defs>

                    {/* Uncut Parent Sheet Base */}
                    <rect x="0" y="0" width={sheetW} height={sheetH} fill="url(#wastePattern)" stroke="#94a3b8" strokeWidth="2" />

                    {/* Placed Child Pieces */}
                    {activeLayout.pieces.map((p, idx) => (
                      <g key={p.id}>
                        <rect
                          x={p.x}
                          y={p.y}
                          width={p.w}
                          height={p.h}
                          fill="#3b82f6"
                          fillOpacity="0.85"
                          stroke="#1e40af"
                          strokeWidth="2"
                          rx="3"
                        />
                        {/* Piece Number Label */}
                        <text
                          x={p.x + p.w / 2}
                          y={p.y + p.h / 2}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill="#ffffff"
                          fontSize={Math.max(14, p.w * 0.12)}
                          fontWeight="900"
                          fontFamily="sans-serif"
                        >
                          #{idx + 1}
                        </text>
                        {/* Dimension Label */}
                        <text
                          x={p.x + p.w / 2}
                          y={p.y + p.h / 2 + Math.max(16, p.w * 0.15)}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill="#ffffff"
                          fillOpacity="0.8"
                          fontSize={Math.max(9, p.w * 0.07)}
                          fontWeight="bold"
                          fontFamily="monospace"
                        >
                          {p.w}×{p.h}
                        </text>
                      </g>
                    ))}
                  </svg>
                </div>

                {/* Visual Legend */}
                <div className="flex flex-wrap items-center justify-center gap-6 text-xs font-bold pt-2 text-muted-foreground border-t">
                  <div className="flex items-center gap-2">
                    <div className="w-4 h-4 rounded bg-blue-600 border border-blue-800" />
                    <span>Usable Bill Book ({cutW} × {cutH} mm)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="w-4 h-4 rounded bg-slate-200 border border-slate-400" />
                    <span>Scrap / Offcut Margins</span>
                  </div>
                </div>
              </div>

              {/* Machine Operator Step-by-Step Guillotine Sequence */}
              <div className="border rounded-2xl p-6 bg-card/60 space-y-4">
                <div className="flex justify-between items-center">
                  <div className="text-xs font-black uppercase tracking-wider text-primary flex items-center gap-2">
                    <Printer className="w-4 h-4" /> Guillotine Operator Cutting Order
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={copyOperatorGuide}
                    className="text-xs font-bold h-8 gap-1.5"
                  >
                    <Copy className="w-3.5 h-3.5" /> Copy Order
                  </Button>
                </div>

                <div className="space-y-2.5">
                  {activeLayout.operatorCutSteps.map((step, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl bg-muted/30 border text-xs leading-relaxed flex items-start gap-3"
                    >
                      <span className="w-6 h-6 rounded-lg bg-primary text-primary-foreground font-black flex items-center justify-center flex-shrink-0 text-xs">
                        {idx + 1}
                      </span>
                      <span className="font-medium text-foreground pt-0.5">{step}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
