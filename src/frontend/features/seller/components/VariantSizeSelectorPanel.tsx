'use client';

import {
  FOOTWEAR_AUDIENCES,
  FOOTWEAR_SIZE_STANDARDS,
  FootwearAudience,
  FootwearStandard,
} from '@/shared/config/footwear-sizes';

interface VariantSizeSelectorPanelProps {
  headingLabel: string;
  systemBadge: string;
  helperText?: string;
  selectionMode?: 'multiple' | 'single';
  sizeOptions: string[];
  selectedSizes: string[];
  customSizeInput: string;
  customPlaceholder: string;
  addButtonLabel: string;
  isFootwear: boolean;
  footwearStandard: FootwearStandard;
  footwearAudience: FootwearAudience;
  onChangeFootwearStandard: (std: FootwearStandard) => void;
  onChangeFootwearAudience: (aud: FootwearAudience) => void;
  onToggleSize: (size: string) => void;
  onChangeCustomSizeInput: (val: string) => void;
  onAddCustomSize: () => void;
}

export function VariantSizeSelectorPanel({
  headingLabel,
  systemBadge,
  helperText,
  selectionMode = 'multiple',
  sizeOptions,
  selectedSizes,
  customSizeInput,
  customPlaceholder,
  addButtonLabel,
  isFootwear,
  footwearStandard,
  footwearAudience,
  onChangeFootwearStandard,
  onChangeFootwearAudience,
  onToggleSize,
  onChangeCustomSizeInput,
  onAddCustomSize,
}: VariantSizeSelectorPanelProps) {
  const activeStdMeta = FOOTWEAR_SIZE_STANDARDS.find((s) => s.id === footwearStandard);
  const extraSelectedSizes = selectedSizes.filter((sz) => !sizeOptions.includes(sz));
  const isSingle = selectionMode === 'single';

  return (
    <div className="space-y-3 bg-slate-50 p-4 rounded-2xl border border-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="block font-bold text-navy uppercase tracking-wider text-xs">
          {headingLabel}
        </label>
        <span className="text-[11px] text-navy font-bold">System: {systemBadge}</span>
      </div>

      {helperText && <p className="text-[11px] text-slate-600 font-medium">{helperText}</p>}

      {isFootwear && (
        <div className="bg-white border border-slate-200 rounded-xl p-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mr-1">
                Size Standard:
              </span>
              {FOOTWEAR_SIZE_STANDARDS.map((std) => {
                const isActiveStd = footwearStandard === std.id;
                return (
                  <button
                    key={std.id}
                    type="button"
                    onClick={() => onChangeFootwearStandard(std.id)}
                    title={std.description}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                      isActiveStd
                        ? 'bg-navy text-white shadow-2xs'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {std.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mr-1">
                Range:
              </span>
              {FOOTWEAR_AUDIENCES.map((aud) => {
                const isActiveAud = footwearAudience === aud.id;
                return (
                  <button
                    key={aud.id}
                    type="button"
                    onClick={() => onChangeFootwearAudience(aud.id)}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-all cursor-pointer ${
                      isActiveAud
                        ? 'bg-orange/15 text-orange border border-orange/40'
                        : 'bg-slate-50 text-slate-600 border border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {aud.label}
                  </button>
                );
              })}
            </div>
          </div>
          {activeStdMeta && (
            <p className="text-[10px] text-slate-500 font-medium">
              {activeStdMeta.description} — You can select sizes from one or multiple standards.
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {sizeOptions.map((sz) => {
          const isSelected = selectedSizes.includes(sz);
          return (
            <button
              key={sz}
              type="button"
              onClick={() => onToggleSize(sz)}
              className={`px-3.5 py-1.5 rounded-xl font-bold text-xs transition-all cursor-pointer ${
                isSelected
                  ? 'bg-orange text-white shadow-xs ring-2 ring-orange/20 font-black'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              {sz} {isSelected ? '✓' : isSingle ? '' : '+'}
            </button>
          );
        })}
      </div>

      {extraSelectedSizes.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="text-[10px] font-bold text-slate-500">Also selected:</span>
          {extraSelectedSizes.map((sz) => (
            <button
              key={sz}
              type="button"
              onClick={() => onToggleSize(sz)}
              className="px-2.5 py-1 rounded-lg bg-orange text-white font-bold text-[11px] shadow-2xs cursor-pointer hover:bg-rose-600 transition-colors"
              title="Click to remove size"
            >
              {sz} ✕
            </button>
          ))}
        </div>
      )}

      <div className="flex items-center gap-2 pt-2">
        <input
          type="text"
          placeholder={customPlaceholder}
          value={customSizeInput}
          onChange={(e) => onChangeCustomSizeInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), onAddCustomSize())}
          className="bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-900 font-medium focus:outline-none min-w-[230px]"
        />
        <button
          type="button"
          onClick={onAddCustomSize}
          className="px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-xs rounded-xl cursor-pointer"
        >
          {addButtonLabel}
        </button>
      </div>
    </div>
  );
}
