/* eslint-disable @next/next/no-img-element */
'use client';

import {
  Camera,
  Check,
  Info,
  Key,
  Layers,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Sparkles,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';

import {
  renderCutoutStudioOnCanvas,
  renderPhotoshootResultOnCanvas,
} from '@/frontend/features/seller/utils/studio-canvas-processor';
import {
  PHOTOSHOOT_SCENE_PRESETS,
  STUDIO_BACKGROUND_PRESETS,
  StudioAspectRatio,
  StudioBackgroundStyle,
  StudioEngineMode,
} from '@/shared/config/ai-studio-presets';

interface AiStudioEnhancerModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialImageUrl?: string;
  productName?: string;
  productCategory?: string;
  onApply: (enhancedFile: File, previewUrl: string) => Promise<void> | void;
}

export function AiStudioEnhancerModal({
  isOpen,
  onClose,
  initialImageUrl,
  productName,
  productCategory,
  onApply,
}: AiStudioEnhancerModalProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewOriginalUrl, setPreviewOriginalUrl] = useState<string>('');
  const [studioResultBase64, setStudioResultBase64] = useState<string>('');
  const [resultType, setResultType] = useState<StudioEngineMode>('photoshoot');
  const [engineUsedLabel, setEngineUsedLabel] = useState<string>('');
  const [infoNotice, setInfoNotice] = useState<string | null>(null);

  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [isApplying, setIsApplying] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [progressStatus, setProgressStatus] = useState<string>('Creating studio photoshoot...');
  const [showTokenInput, setShowTokenInput] = useState<boolean>(false);
  const [hfToken, setHfToken] = useState<string>('');

  // Engine & Scene Controls
  const [engineMode, setEngineMode] = useState<StudioEngineMode>('photoshoot');
  const [scenePresetId, setScenePresetId] = useState<string>('luxury_catalog');
  const [customPrompt, setCustomPrompt] = useState<string>('');

  // Canvas Finishing Controls
  const [bgStyle, setBgStyle] = useState<StudioBackgroundStyle>('white');
  const [aspectRatio, setAspectRatio] = useState<StudioAspectRatio>('3:4');
  const [enableShadow, setEnableShadow] = useState<boolean>(true);
  const [enableLightingBoost, setEnableLightingBoost] = useState<boolean>(true);
  const [enableEdgeCleanup, setEnableEdgeCleanup] = useState<boolean>(true);
  const [paddingPercent, setPaddingPercent] = useState<number>(8);
  const [viewMode, setViewMode] = useState<'after' | 'before'>('after');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('NAVYA_HF_TOKEN') || '';
      setHfToken(saved);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      setErrorMessage(null);
      setInfoNotice(null);
      setStudioResultBase64('');
      setEngineUsedLabel('');
      if (initialImageUrl) {
        setPreviewOriginalUrl(initialImageUrl);
      } else {
        setPreviewOriginalUrl('');
        setSelectedFile(null);
      }
    }
  }, [isOpen, initialImageUrl]);

  const handleSaveToken = () => {
    const trimmed = hfToken.trim();
    if (trimmed) {
      localStorage.setItem('NAVYA_HF_TOKEN', trimmed);
      setShowTokenInput(false);
      setErrorMessage(null);
    }
  };

  const handleSelectLocalFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setErrorMessage('Please select a valid image file (JPG, PNG, WebP).');
      return;
    }
    setSelectedFile(file);
    setPreviewOriginalUrl(URL.createObjectURL(file));
    setStudioResultBase64('');
    setInfoNotice(null);
    setErrorMessage(null);
  };

  const handleGenerateStudioPhoto = async (requestedMode: StudioEngineMode = engineMode) => {
    if (!previewOriginalUrl && !selectedFile) {
      setErrorMessage('Please select or upload a product photo first.');
      return;
    }

    setIsProcessing(true);
    setErrorMessage(null);
    setInfoNotice(null);
    setProgressStatus(
      requestedMode === 'photoshoot'
        ? 'Generating AI Photoshoot scene & matching studio lighting...'
        : 'Creating high-precision cutout & studio lighting...',
    );

    try {
      const headers: Record<string, string> = {};
      if (hfToken.trim()) {
        headers['x-hf-token'] = hfToken.trim();
      }

      let response: Response;
      if (selectedFile) {
        const formData = new FormData();
        formData.append('file', selectedFile);
        formData.append('mode', requestedMode);
        formData.append('scenePresetId', scenePresetId);
        if (customPrompt.trim()) formData.append('customPrompt', customPrompt.trim());
        if (productName?.trim()) formData.append('productName', productName.trim());
        if (productCategory?.trim()) formData.append('productCategory', productCategory.trim());

        response = await fetch('/api/v1/seller/ai/studio-enhance', {
          method: 'POST',
          headers,
          body: formData,
        });
      } else {
        response = await fetch('/api/v1/seller/ai/studio-enhance', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...headers,
          },
          body: JSON.stringify({
            imageUrl: previewOriginalUrl,
            mode: requestedMode,
            scenePresetId,
            customPrompt: customPrompt.trim(),
            productName: productName?.trim() || '',
            productCategory: productCategory?.trim() || '',
          }),
        });
      }

      const data = await response.json().catch(() => ({}));
      const outputImage = data.data?.image || data.data?.cutout;

      if (!response.ok || !data.success || !outputImage) {
        if (data.code === 'TOKEN_REQUIRED' || data.code === 'INVALID_TOKEN') {
          setShowTokenInput(true);
        }
        throw new Error(
          data.message || 'AI Studio could not process this photo. Please try another photo.',
        );
      }

      const actualType: StudioEngineMode =
        data.data?.resultType === 'cutout' ? 'cutout' : requestedMode;
      setResultType(actualType);
      setEngineUsedLabel(data.data?.engineUsed || 'BRIA Studio AI');
      setStudioResultBase64(outputImage);
      setViewMode('after');
      if (data.data?.fallbackNotice) {
        setInfoNotice(data.data.fallbackNotice);
      }
    } catch (err: any) {
      console.error('[AI_STUDIO_MODAL_ERROR]', err);
      setErrorMessage(err.message || 'Error occurred while creating studio photo.');
    } finally {
      setIsProcessing(false);
    }
  };

  const renderStudioCanvas = useCallback(() => {
    if (!studioResultBase64 || !canvasRef.current) return;
    const canvas = canvasRef.current;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (resultType === 'photoshoot') {
        renderPhotoshootResultOnCanvas(canvas, img, aspectRatio, enableLightingBoost);
      } else {
        renderCutoutStudioOnCanvas(canvas, img, {
          bgStyle,
          aspectRatio,
          enableShadow,
          enableLightingBoost,
          enableEdgeCleanup,
          paddingPercent,
        });
      }
    };
    img.src = studioResultBase64;
  }, [
    studioResultBase64,
    resultType,
    bgStyle,
    aspectRatio,
    enableShadow,
    enableLightingBoost,
    enableEdgeCleanup,
    paddingPercent,
  ]);

  useEffect(() => {
    renderStudioCanvas();
  }, [renderStudioCanvas]);

  const handleApplyStudioPhoto = async () => {
    if (!canvasRef.current) return;
    setIsApplying(true);

    try {
      const canvas = canvasRef.current;
      const isTransparentPng = resultType === 'cutout' && bgStyle === 'transparent';
      const outputMime = isTransparentPng ? 'image/png' : 'image/webp';
      const outputExt = isTransparentPng ? 'png' : 'webp';

      canvas.toBlob(
        async (blob) => {
          if (!blob) {
            setErrorMessage('Failed to export studio photo.');
            setIsApplying(false);
            return;
          }

          const fileName = `studio-${Date.now()}-${Math.random().toString(36).substring(2, 7)}.${outputExt}`;
          const enhancedFile = new File([blob], fileName, { type: outputMime });
          const previewUrl = URL.createObjectURL(blob);

          await onApply(enhancedFile, previewUrl);
          setIsApplying(false);
          onClose();
        },
        outputMime,
        0.94,
      );
    } catch (err: any) {
      console.error('[APPLY_STUDIO_PHOTO_ERROR]', err);
      setErrorMessage(err.message || 'Failed to apply studio photo.');
      setIsApplying(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-navy/80 backdrop-blur-md overflow-y-auto">
      <div className="relative w-full max-w-5xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-auto flex flex-col max-h-[94vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 bg-slate-50/80">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-orange/10 border border-orange/20 flex items-center justify-center text-orange">
              <Camera className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-extrabold text-navy">
                  JiivaaKart AI Photoshoot Studio
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
                  {engineUsedLabel || 'Real Photoshoot & Cutout Engine'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Convert normal mobile clicks into real studio lookbook photography with matched
                lighting, shadows & catalog framing.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/50 rounded-xl transition-all cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {showTokenInput && (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-2.5">
              <div className="flex items-start gap-2">
                <Key className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <strong className="block font-bold">Optional Hugging Face Token</strong>
                  <p className="text-[11px] text-amber-800 mt-0.5">
                    Adding a free token from{' '}
                    <a
                      href="https://huggingface.co/settings/tokens"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline font-bold text-orange hover:text-orange-hover"
                    >
                      huggingface.co/settings/tokens
                    </a>{' '}
                    boosts GPU priority during peak hours.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="password"
                  placeholder="Paste free token: hf_..."
                  value={hfToken}
                  onChange={(e) => setHfToken(e.target.value)}
                  className="flex-1 px-3 py-2 bg-white border border-amber-300 rounded-xl text-xs font-mono text-slate-900 focus:outline-none focus:border-navy"
                />
                <button
                  type="button"
                  onClick={handleSaveToken}
                  className="px-4 py-2 bg-navy hover:bg-navy-hover text-white text-xs font-bold rounded-xl transition-all cursor-pointer"
                >
                  Save & Activate
                </button>
              </div>
            </div>
          )}

          {errorMessage && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center justify-between gap-2">
              <span>{errorMessage}</span>
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                className="text-[10px] font-bold text-rose-600 hover:underline shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {infoNotice && (
            <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 text-xs flex items-start gap-2">
              <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
              <span>{infoNotice}</span>
            </div>
          )}

          {/* Main Workspace */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Preview Stage (Left) */}
            <div className="lg:col-span-7 flex flex-col items-center justify-center bg-slate-100 rounded-2xl border border-slate-200 p-3 sm:p-4 min-h-[380px] relative overflow-hidden">
              {studioResultBase64 && (
                <div className="absolute top-3 left-3 z-10 flex items-center gap-1 bg-white/95 backdrop-blur-md p-1 rounded-xl shadow-xs border border-slate-200 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setViewMode('after')}
                    className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                      viewMode === 'after'
                        ? 'bg-orange text-white shadow-xs'
                        : 'text-slate-600 hover:text-navy'
                    }`}
                  >
                    Studio Photoshoot
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('before')}
                    className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                      viewMode === 'before'
                        ? 'bg-orange text-white shadow-xs'
                        : 'text-slate-600 hover:text-navy'
                    }`}
                  >
                    Original
                  </button>
                </div>
              )}

              {isProcessing ? (
                <div className="flex flex-col items-center justify-center p-8 text-center space-y-3">
                  <div className="relative">
                    <div className="w-14 h-14 rounded-2xl bg-orange/10 border-2 border-orange border-t-transparent animate-spin flex items-center justify-center" />
                    <Sparkles className="w-6 h-6 text-orange absolute inset-0 m-auto animate-pulse" />
                  </div>
                  <div>
                    <h4 className="text-sm font-extrabold text-navy">
                      {engineMode === 'photoshoot'
                        ? 'Shooting Real Studio Scene with AI...'
                        : 'Preparing Precision Studio Cutout...'}
                    </h4>
                    <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">{progressStatus}</p>
                  </div>
                </div>
              ) : previewOriginalUrl ? (
                <div className="w-full h-full max-h-[500px] flex items-center justify-center relative">
                  <canvas
                    ref={canvasRef}
                    className={`max-w-full max-h-[470px] object-contain rounded-xl shadow-md transition-all ${
                      studioResultBase64 && viewMode === 'after' ? 'block' : 'hidden'
                    }`}
                  />

                  <img
                    src={previewOriginalUrl}
                    alt="Original Upload"
                    loading="lazy"
                    decoding="async"
                    className={`max-w-full max-h-[470px] object-contain rounded-xl shadow-xs ${
                      !studioResultBase64 || viewMode === 'before' ? 'block' : 'hidden'
                    }`}
                  />
                </div>
              ) : (
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="flex flex-col items-center justify-center p-8 text-center cursor-pointer hover:bg-slate-200/50 rounded-2xl transition-all border-2 border-dashed border-slate-300 w-full h-full"
                >
                  <Upload className="w-10 h-10 text-slate-400 mb-2" />
                  <p className="text-xs font-bold text-slate-700">Click to select product photo</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Supports mobile camera clicks, JPG, PNG, WebP up to 8MB
                  </p>
                  <button
                    type="button"
                    className="mt-3 px-4 py-2 bg-navy text-white text-xs font-bold rounded-xl shadow-xs"
                  >
                    Choose Photo
                  </button>
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => {
                  if (e.target.files?.[0]) handleSelectLocalFile(e.target.files[0]);
                }}
                className="hidden"
              />
            </div>

            {/* Studio Controls Panel (Right) */}
            <div className="lg:col-span-5 flex flex-col justify-between space-y-4 bg-slate-50 p-4 rounded-2xl border border-slate-200">
              <div className="space-y-4 text-xs">
                {/* Mode Selector Tabs */}
                <div className="grid grid-cols-2 gap-2 p-1 bg-white rounded-xl border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setEngineMode('photoshoot')}
                    className={`py-2 px-2.5 rounded-lg font-extrabold text-[11px] flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      engineMode === 'photoshoot'
                        ? 'bg-navy text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Wand2 className="w-3.5 h-3.5 text-orange" />
                    AI Real Photoshoot
                  </button>
                  <button
                    type="button"
                    onClick={() => setEngineMode('cutout')}
                    className={`py-2 px-2.5 rounded-lg font-extrabold text-[11px] flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      engineMode === 'cutout'
                        ? 'bg-navy text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5 text-orange" />
                    Studio Cutout
                  </button>
                </div>

                {/* Scene Presets when in AI Real Photoshoot Mode */}
                {engineMode === 'photoshoot' && (
                  <div className="space-y-2.5">
                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-500">
                      Photoshoot Set / Environment
                    </label>
                    <div className="grid grid-cols-1 gap-1.5 max-h-[210px] overflow-y-auto pr-0.5">
                      {PHOTOSHOOT_SCENE_PRESETS.map((scene) => {
                        const selected = scenePresetId === scene.id && !customPrompt.trim();
                        return (
                          <button
                            key={scene.id}
                            type="button"
                            onClick={() => {
                              setScenePresetId(scene.id);
                              setCustomPrompt('');
                            }}
                            className={`p-2 rounded-xl border text-left flex items-center gap-2.5 transition-all cursor-pointer ${
                              selected
                                ? 'border-navy bg-white ring-2 ring-navy/15 shadow-2xs'
                                : 'border-slate-200 bg-white/70 hover:bg-white'
                            }`}
                          >
                            <span
                              className={`w-7 h-7 rounded-lg border shrink-0 ${scene.swatchClass}`}
                            />
                            <div className="min-w-0 flex-1">
                              <span className="block font-extrabold text-navy text-xs truncate">
                                {scene.label}
                              </span>
                              <span className="block text-[10px] text-slate-500 truncate">
                                {scene.shortDesc}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">
                        Or Describe Custom Shoot Background (Optional)
                      </label>
                      <input
                        type="text"
                        value={customPrompt}
                        onChange={(e) => setCustomPrompt(e.target.value)}
                        placeholder="e.g. Rustic wooden boutique shelf with warm golden sunlight"
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-navy"
                      />
                    </div>
                  </div>
                )}

                {/* Generate / Re-run Action Button */}
                <button
                  type="button"
                  disabled={!previewOriginalUrl || isProcessing}
                  onClick={() => handleGenerateStudioPhoto(engineMode)}
                  className="w-full py-2.5 px-4 bg-orange hover:bg-orange-hover text-white font-extrabold text-xs rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95 disabled:opacity-50"
                >
                  {isProcessing ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      Generating...
                    </>
                  ) : studioResultBase64 ? (
                    <>
                      <RefreshCw className="w-4 h-4" />
                      {engineMode === 'photoshoot'
                        ? 'Re-generate AI Photoshoot'
                        : 'Re-generate Studio Cutout'}
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      {engineMode === 'photoshoot'
                        ? 'Create Real AI Photoshoot'
                        : 'Create Clean Studio Cutout'}
                    </>
                  )}
                </button>

                {/* Post-Render Catalog Adjustments */}
                {studioResultBase64 && (
                  <div className="space-y-3 pt-2 border-t border-slate-200">
                    {/* Aspect Ratio */}
                    <div>
                      <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                        Catalog Frame Ratio
                      </label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { id: '3:4', label: '3:4 Catalog' },
                            { id: '1:1', label: '1:1 Square' },
                            { id: 'original', label: 'Original' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setAspectRatio(opt.id)}
                            className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                              aspectRatio === opt.id
                                ? 'bg-navy text-white border-navy'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Cutout-Specific Cyclorama Backgrounds & Shadows */}
                    {resultType === 'cutout' && (
                      <>
                        <div>
                          <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                            Cyclorama Studio Backdrop
                          </label>
                          <div className="grid grid-cols-3 gap-1.5">
                            {STUDIO_BACKGROUND_PRESETS.map((preset) => (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() => setBgStyle(preset.id)}
                                className={`p-1.5 rounded-xl border text-left font-bold flex items-center gap-1.5 transition-all cursor-pointer text-[11px] ${
                                  bgStyle === preset.id
                                    ? 'border-navy bg-white shadow-xs ring-2 ring-navy/15 text-navy'
                                    : 'border-slate-200 bg-white/70 text-slate-600 hover:bg-white'
                                }`}
                              >
                                <span
                                  className={`w-3.5 h-3.5 rounded-full border shrink-0 ${preset.swatchClass}`}
                                />
                                <span className="truncate">{preset.label}</span>
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
                            <span className="flex items-center gap-1">
                              <Sliders className="w-3 h-3 text-slate-400" /> Subject Padding
                            </span>
                            <span className="font-mono text-navy">{paddingPercent}%</span>
                          </div>
                          <input
                            type="range"
                            min={4}
                            max={18}
                            value={paddingPercent}
                            onChange={(e) => setPaddingPercent(Number(e.target.value))}
                            className="w-full accent-navy cursor-pointer"
                          />
                        </div>

                        <label className="flex items-center justify-between p-2 rounded-xl bg-white border border-slate-200 cursor-pointer">
                          <span className="text-[11px] font-bold text-slate-700">
                            Natural Silhouette Floor Shadow
                          </span>
                          <input
                            type="checkbox"
                            checked={enableShadow}
                            onChange={(e) => setEnableShadow(e.target.checked)}
                            className="w-4 h-4 accent-navy rounded cursor-pointer"
                          />
                        </label>

                        <label className="flex items-center justify-between p-2 rounded-xl bg-white border border-slate-200 cursor-pointer">
                          <span className="text-[11px] font-bold text-slate-700">
                            Edge Halo Cleanup (Defringe)
                          </span>
                          <input
                            type="checkbox"
                            checked={enableEdgeCleanup}
                            onChange={(e) => setEnableEdgeCleanup(e.target.checked)}
                            className="w-4 h-4 accent-navy rounded cursor-pointer"
                          />
                        </label>
                      </>
                    )}

                    <label className="flex items-center justify-between p-2 rounded-xl bg-white border border-slate-200 cursor-pointer">
                      <span className="text-[11px] font-bold text-slate-700">
                        DSLR White-Balance & Clarity Polish
                      </span>
                      <input
                        type="checkbox"
                        checked={enableLightingBoost}
                        onChange={(e) => setEnableLightingBoost(e.target.checked)}
                        className="w-4 h-4 accent-navy rounded cursor-pointer"
                      />
                    </label>
                  </div>
                )}

                {previewOriginalUrl && (
                  <div className="flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-[11px] font-bold text-slate-500 hover:text-navy hover:underline cursor-pointer"
                    >
                      Choose Different Photo
                    </button>
                  </div>
                )}
              </div>

              {studioResultBase64 && (
                <div className="pt-3 border-t border-slate-200">
                  <button
                    type="button"
                    disabled={isApplying}
                    onClick={handleApplyStudioPhoto}
                    className="w-full py-3 px-4 bg-navy hover:bg-navy-hover text-white font-extrabold text-xs rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95 disabled:opacity-50"
                  >
                    {isApplying ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" /> Saving Studio Photo...
                      </>
                    ) : (
                      <>
                        <Check className="w-4 h-4 text-emerald-400" /> Apply Studio Photo to Product
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>JiivaaKart AI Studio • Bria Product Shot & RMBG-2.0 Engine</span>
          </div>
          <button
            type="button"
            onClick={() => setShowTokenInput((prev) => !prev)}
            className="text-[10px] font-bold text-slate-400 hover:text-navy flex items-center gap-1 cursor-pointer"
          >
            <Key className="w-3 h-3" /> {hfToken ? 'API Token Configured' : 'Configure Free Token'}
          </button>
        </div>
      </div>
    </div>
  );
}
