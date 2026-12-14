/* eslint-disable @next/next/no-img-element */
'use client';

import { Check, ImageIcon, Layers, Plus, Star, Upload, X } from 'lucide-react';
import { useState } from 'react';

interface GalleryImageOption {
  imageUrl?: string;
  url?: string;
  secureUrl?: string;
}

interface VariantMultiPhotoPickerProps {
  /** Ordered list of image URLs assigned to this variant or color */
  images: string[];
  /** Product-level gallery images that can optionally be multi-selected into this variant */
  galleryImages?: GalleryImageOption[];
  /** Whether an upload is currently in progress for this variant/color */
  isUploading?: boolean;
  /** Compact mode for dense variant matrix table rows vs card mode for Color Photos cards */
  compact?: boolean;
  /** Accessible label for the variant/color (e.g. "Black" or "UK 8") */
  label?: string;
  /** Called with one or more chosen/dropped image files */
  onUploadFiles: (files: File[]) => void;
  /** Called to toggle a gallery image URL in or out of this variant's images list */
  onToggleGalleryImage?: (imageUrl: string) => void;
  /** Called to promote an uploaded variant image to index 0 (Main cover image) */
  onSetPrimaryImage: (imageUrl: string) => void;
  /** Called to remove a specific image URL from this variant */
  onRemoveImage: (imageUrl: string) => void;
  /** Optional quick helper to copy this variant's photo set across all sibling variants (e.g. SIZE_ONLY) */
  onCopyToAll?: () => void;
  copyToAllLabel?: string;
}

export function VariantMultiPhotoPicker({
  images,
  galleryImages = [],
  isUploading = false,
  compact = false,
  label = 'variant',
  onUploadFiles,
  onToggleGalleryImage,
  onSetPrimaryImage,
  onRemoveImage,
  onCopyToAll,
  copyToAllLabel = 'Apply to all sizes',
}: VariantMultiPhotoPickerProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [showGalleryPicker, setShowGalleryPicker] = useState(false);

  const cleanGalleryUrls = galleryImages
    .map((img) =>
      (typeof img === 'string' ? img : img.imageUrl || img.secureUrl || img.url || '').trim(),
    )
    .filter(Boolean);

  const handleFilesSelected = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const validImages = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (validImages.length > 0) {
      onUploadFiles(validImages);
    }
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);
        handleFilesSelected(e.dataTransfer.files);
      }}
      className={`rounded-xl transition-all ${
        isDragging
          ? 'ring-2 ring-orange bg-orange-50/50 border-orange'
          : compact
            ? 'border border-transparent'
            : 'border border-dashed border-slate-200 bg-slate-50/60 p-2'
      }`}
    >
      {/* Uploaded thumbnails strip + quick add tile */}
      <div className="flex flex-wrap items-center gap-1.5">
        {images.map((imgUrl, idx) => (
          <div
            key={`${imgUrl}-${idx}`}
            className={`relative group rounded-lg overflow-hidden border bg-slate-50 shrink-0 shadow-2xs ${
              compact ? 'w-10 h-12' : 'w-14 h-16'
            } ${idx === 0 ? 'border-orange ring-1 ring-orange/40' : 'border-slate-200'}`}
          >
            <img
              src={imgUrl}
              alt={`${label} photo ${idx + 1}`}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover"
            />
            {idx === 0 ? (
              <span
                className="absolute bottom-0 inset-x-0 bg-orange/90 text-white text-[8px] font-extrabold text-center py-0.5 leading-none"
                title="Main photo for this variant"
              >
                Main
              </span>
            ) : (
              <button
                type="button"
                onClick={() => onSetPrimaryImage(imgUrl)}
                className="absolute bottom-0.5 left-0.5 w-4 h-4 rounded-full bg-navy/80 hover:bg-orange text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                title="Set as main variant photo"
              >
                <Star className="w-2.5 h-2.5 fill-current" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onRemoveImage(imgUrl)}
              className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center shadow-xs opacity-85 hover:opacity-100 transition-opacity cursor-pointer"
              title="Remove photo"
            >
              <X className="w-2.5 h-2.5" />
            </button>
          </div>
        ))}

        {/* Direct Multi-File Upload Tile / Button */}
        <label
          className={`flex flex-col items-center justify-center rounded-lg border border-dashed transition-colors cursor-pointer shrink-0 ${
            isUploading
              ? 'border-orange bg-orange-50 text-orange'
              : 'border-slate-300 bg-white hover:border-orange hover:bg-orange-50/40 text-slate-600'
          } ${compact ? 'min-w-[44px] h-12 px-1.5' : 'min-w-[60px] h-16 px-2'}`}
          title={`Upload 1 or more photos for ${label}`}
        >
          {isUploading ? (
            <span className="text-[9px] font-bold text-orange animate-pulse text-center leading-tight">
              Uploading...
            </span>
          ) : images.length === 0 ? (
            <>
              <Upload className={`${compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} text-orange mb-0.5`} />
              <span className="text-[9px] font-bold text-navy leading-tight text-center">
                {compact ? '+ Photos' : 'Upload Photos'}
              </span>
            </>
          ) : (
            <>
              <Plus className="w-3.5 h-3.5 text-orange" />
              <span className="text-[8px] font-bold text-navy leading-tight">Add</span>
            </>
          )}
          <input
            type="file"
            multiple
            accept="image/*"
            disabled={isUploading}
            onChange={(e) => {
              handleFilesSelected(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />
        </label>
      </div>

      {/* Meta & Action Row */}
      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
        <span className="text-[9px] font-bold text-slate-500 flex items-center gap-1">
          <ImageIcon className="w-2.5 h-2.5 text-slate-400" />
          {images.length === 0
            ? compact
              ? 'Drop or select multi-photos'
              : 'Drop multiple photos or click Upload Photos'
            : `${images.length} photo${images.length > 1 ? 's' : ''}`}
        </span>

        {cleanGalleryUrls.length > 0 && onToggleGalleryImage && (
          <button
            type="button"
            onClick={() => setShowGalleryPicker((prev) => !prev)}
            className={`text-[9px] font-bold px-1.5 py-0.5 rounded border transition-colors cursor-pointer ${
              showGalleryPicker
                ? 'bg-navy text-white border-navy'
                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
            }`}
            title="Select multiple photos from your product gallery"
          >
            {showGalleryPicker ? 'Hide Gallery' : 'Pick from Gallery'}
          </button>
        )}

        {onCopyToAll && images.length > 0 && (
          <button
            type="button"
            onClick={onCopyToAll}
            className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 transition-colors cursor-pointer"
            title="Copy this photo set to all sizes"
          >
            <Layers className="w-2.5 h-2.5" />
            {copyToAllLabel}
          </button>
        )}
      </div>

      {/* Multi-Select Product Gallery Strip (Optional) */}
      {showGalleryPicker && cleanGalleryUrls.length > 0 && onToggleGalleryImage && (
        <div className="mt-2 p-2 bg-white border border-slate-200 rounded-lg space-y-1">
          <p className="text-[9px] font-bold text-slate-500">
            Tap photos to select/deselect multiple for {label}:
          </p>
          <div className="flex flex-wrap gap-1.5">
            {cleanGalleryUrls.map((url, gIdx) => {
              const isSelected = images.includes(url);
              return (
                <button
                  key={`${url}-${gIdx}`}
                  type="button"
                  onClick={() => onToggleGalleryImage(url)}
                  className={`relative w-8 h-9 rounded border overflow-hidden cursor-pointer transition-all ${
                    isSelected
                      ? 'border-emerald-600 ring-2 ring-emerald-500/40 scale-105'
                      : 'border-slate-200 opacity-70 hover:opacity-100 hover:border-slate-400'
                  }`}
                  title={isSelected ? 'Click to unselect photo' : 'Click to add photo to variant'}
                >
                  <img
                    src={url}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover"
                  />
                  {isSelected && (
                    <span className="absolute inset-0 bg-emerald-600/25 flex items-center justify-center">
                      <Check className="w-3.5 h-3.5 text-white drop-shadow" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
