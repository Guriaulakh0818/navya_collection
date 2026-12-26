/* eslint-disable @next/next/no-img-element */
'use client';

import {
  ArrowLeft,
  Boxes,
  CheckCircle2,
  CreditCard,
  Globe,
  HelpCircle,
  ImageIcon,
  Layers,
  Package,
  Percent,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Tag,
  Trash2,
  Truck,
  Upload,
  Video,
  Wallet,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { CommissionService } from '@/backend/services/commission.service';
import {
  CATEGORY_TAXONOMY,
  getFlattenedCategoryOptions,
  MainCategoryOption,
  SubCategoryOption,
} from '@/config/categories.config';
import {
  CATEGORY_ENGINE_TAXONOMY,
  resolveAttributeTemplate,
  resolveSizeSystem,
  SIZE_SYSTEMS,
} from '@/config/product-attribute-engine';
import { AiStudioEnhancerModal } from '@/frontend/features/seller/components/AiStudioEnhancerModal';
import { VariantMultiPhotoPicker } from '@/frontend/features/seller/components/VariantMultiPhotoPicker';
import { VariantSizeSelectorPanel } from '@/frontend/features/seller/components/VariantSizeSelectorPanel';
import {
  FOOTWEAR_AUDIENCES,
  FOOTWEAR_SIZE_STANDARDS,
  FootwearAudience,
  FootwearStandard,
  getAllFootwearPresetSizes,
  getFootwearSizes,
  inferFootwearAudience,
  inferFootwearStandardFromSizes,
  isFootwearSizeSystem,
} from '@/shared/config/footwear-sizes';
import {
  autoCategorizeProduct,
  ExtractedAttributes,
  RankedCategoryCandidate,
  SpotlightCurationItem,
} from '@/shared/utils/auto-categorizer';
import { resolveRecommendedProductGst } from '@/shared/utils/product-gst';
import {
  buildSingleProductVariants,
  deriveVariantStateFromExisting,
  ProductVariantMode,
  SingleVariantInput,
} from '@/shared/utils/single-variant-helper';
import {
  mergeUniqueVariantImages,
  normalizeVariantImages,
  removeVariantImageAt,
  reorderPrimaryVariantImage,
} from '@/shared/utils/variant-images';

import { useSellerLanguage } from '../context/SellerLanguageContext';

type ProductFormProps = {
  productId?: string;
  initialData?: any;
  adminShopMode?: boolean;
  initialShopId?: string;
};

type AdminShopOption = {
  id: string;
  name: string;
  slug: string;
  city?: string;
  state?: string;
  hasGst?: boolean;
  status?: string;
};

const COMMON_COLORS = [
  'Red',
  'Blue',
  'Black',
  'White',
  'Green',
  'Yellow',
  'Pink',
  'Maroon',
  'Gold',
  'Purple',
  'Navy Blue',
  'Beige',
  'Grey',
  'Orange',
  'Brown',
  'Multicolor',
];

const COLOR_HEX_MAP: Record<string, string> = {
  Red: '#ef4444',
  Blue: '#3b82f6',
  Black: '#1e293b',
  White: '#f8fafc',
  Green: '#22c55e',
  Yellow: '#eab308',
  Pink: '#ec4899',
  Maroon: '#881337',
  Gold: '#d97706',
  Purple: '#a855f7',
  'Navy Blue': '#1e3a8a',
  Beige: '#d4b996',
  Grey: '#64748b',
  Orange: '#f97316',
  Brown: '#78350f',
  Multicolor: '#6366f1',
};

type VariantMode = ProductVariantMode;

/**
 * Automatically compresses an image file on the client before upload.
 * Reduces 5MB-15MB DSLR / Phone camera photos to ~300KB-500KB WebP,
 * ensuring fast uploads and never exceeding Vercel's 4.5MB request limit.
 */
async function compressImageFile(file: File, maxDim = 1500, quality = 0.8): Promise<File> {
  if (typeof window === 'undefined' || !file || !file.type.startsWith('image/')) {
    return file;
  }
  // If file is already small (under 750KB), no need to compress
  if (file.size <= 750 * 1024) {
    return file;
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          if (file.size > 3.8 * 1024 * 1024) {
            reject(
              new Error(
                `Photo "${file.name}" is too large and cannot be processed by browser canvas.`,
              ),
            );
            return;
          }
          resolve(file);
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              if (file.size > 3.8 * 1024 * 1024) {
                reject(new Error(`Photo "${file.name}" is too large to upload.`));
                return;
              }
              resolve(file);
              return;
            }
            const cleanName = file.name.replace(/\.[^/.]+$/, '') + '.webp';
            const compressedFile = new File([blob], cleanName, {
              type: 'image/webp',
              lastModified: Date.now(),
            });
            resolve(compressedFile);
          },
          'image/webp',
          quality,
        );
      };
      img.onerror = () => {
        if (file.size > 3.8 * 1024 * 1024) {
          reject(new Error(`Photo "${file.name}" exceeds allowed 4MB upload size.`));
        } else {
          resolve(file);
        }
      };
      img.src = e.target?.result as string;
    };
    reader.onerror = () => {
      if (file.size > 3.8 * 1024 * 1024) {
        reject(new Error(`Photo "${file.name}" exceeds allowed 4MB upload size.`));
      } else {
        resolve(file);
      }
    };
    reader.readAsDataURL(file);
  });
}

function getDefaultFormData(init?: any) {
  return {
    name: init?.name || '',
    brand: init?.brand || '',
    sku: init?.sku || '',
    barcode: init?.barcode || '',
    description: init?.description || '',
    videoUrl: init?.videoUrl || '',
    productType: init?.productType || '',
    price: init?.price ? Number(init.price) : 0,
    compareAtPrice: init?.compareAtPrice ? Number(init.compareAtPrice) : 0,
    costPrice: init?.costPrice ? Number(init.costPrice) : 0,
    taxGstRate:
      init?.taxGstRate !== undefined && init?.taxGstRate !== null ? Number(init.taxGstRate) : 5,
    hsnCode: init?.hsnCode || '6204',
    stock: init?.stock ? Number(init.stock) : 10,
    lowStockThreshold: init?.lowStockThreshold ? Number(init.lowStockThreshold) : 5,
    weight: init?.weight ? Number(init.weight) : 500,
    packageLength: init?.packageLength ? Number(init.packageLength) : 30,
    packageWidth: init?.packageWidth ? Number(init.packageWidth) : 25,
    packageHeight: init?.packageHeight ? Number(init.packageHeight) : 5,
    countryOfOrigin: init?.countryOfOrigin || 'India',
    manufacturerDetails: init?.manufacturerDetails || 'JiivaaKart Artisan Partner, India',
    status: init?.status || 'active',
    returnPolicyType: init?.returnPolicyType || 'RETURN_AND_REPLACEMENT',
    paymentMode: (init?.paymentMode || 'BOTH') as 'BOTH' | 'PREPAID_ONLY' | 'COD_ONLY',
    categoryId: init?.categoryId || '',
    metaTitle: init?.metaTitle || '',
    metaDescription: init?.metaDescription || '',
    metaKeywords: init?.metaKeywords || '',
    focusKeyword: init?.focusKeyword || '',
    occasion: init?.occasion || '',
    color: init?.color || '',
    fabric: init?.fabric || '',
    fit: init?.fit || '',
    pattern: init?.pattern || '',
    sleeve: init?.sleeve || '',
    neck: init?.neck || '',
    attributes: init?.attributes || {},
    images: (() => {
      const raw = (init?.images || []).map((img: any, idx: number) => ({
        ...img,
        imageUrl:
          typeof img === 'string' ? img : (img.imageUrl || img.secureUrl || img.url || '').trim(),
        isPrimary: Boolean(img.isPrimary !== undefined ? img.isPrimary : idx === 0),
        sortOrder: img.sortOrder ?? idx,
      }));
      const primaryIdx = raw.findIndex((img: any) => img.isPrimary);
      if (primaryIdx > 0) {
        const [primaryImg] = raw.splice(primaryIdx, 1);
        raw.unshift(primaryImg);
      } else if (raw.length > 0 && primaryIdx === -1) {
        raw[0].isPrimary = true;
      }
      return raw.map((img: any, idx: number) => ({
        ...img,
        isPrimary: idx === 0,
        sortOrder: idx,
      }));
    })(),
    variants: (init?.variants || []).map((v: any) => {
      const imgs = normalizeVariantImages(v);
      return {
        ...v,
        imageUrl: imgs[0] || '',
        images: imgs,
      };
    }),
  };
}

function normalizeColorPhotosMap(raw: unknown): Record<string, string[]> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, string[]> = {};
  Object.entries(raw as Record<string, unknown>).forEach(([clr, val]) => {
    if (typeof val === 'string' && val.trim()) {
      result[clr] = [val.trim()];
    } else if (Array.isArray(val)) {
      const cleaned = val
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim());
      if (cleaned.length > 0) result[clr] = Array.from(new Set(cleaned));
    }
  });
  return result;
}

export function SellerProductForm({
  productId,
  initialData,
  adminShopMode = false,
  initialShopId,
}: ProductFormProps) {
  const { t } = useSellerLanguage();
  const router = useRouter();
  const backHref = adminShopMode ? '/admin/products' : '/seller/products';
  const [adminShops, setAdminShops] = useState<AdminShopOption[]>([]);
  const [isLoadingAdminShops, setIsLoadingAdminShops] = useState(
    Boolean(adminShopMode && !productId),
  );
  const [targetShopId, setTargetShopId] = useState<string>(
    initialData?.shopId || initialData?.shop?.id || initialShopId || '',
  );
  const [lockedProductShop, setLockedProductShop] = useState<AdminShopOption | null>(
    initialData?.shop
      ? {
          id: initialData.shop.id,
          name: initialData.shop.name,
          slug: initialData.shop.slug || '',
          city: initialData.shop.city || '',
          state: initialData.shop.state || '',
          hasGst:
            typeof initialData.shop.hasGst === 'boolean'
              ? initialData.shop.hasGst
              : Boolean(initialData.shop.gstin),
          status: initialData.shop.status,
        }
      : null,
  );
  const [adminPublishStatus, setAdminPublishStatus] = useState<'active' | 'draft'>(
    initialData?.status === 'draft' ? 'draft' : 'active',
  );
  const [isLoadingProduct, setIsLoadingProduct] = useState(Boolean(productId && !initialData));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadingQueue, setUploadingQueue] = useState<
    { id: string; file: File; previewUrl: string }[]
  >([]);
  const [isDragging, setIsDragging] = useState(false);
  const [categories, setCategories] = useState<any[]>([]);
  const [selectedMainCat, setSelectedMainCat] = useState<string>('group_women');
  const [selectedSectionId, setSelectedSectionId] = useState<string>('');
  const [categorySearch, setCategorySearch] = useState<string>('');
  const [toastMessage, setToastMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const resolvedTargetShop =
    lockedProductShop || adminShops.find((s) => s.id === targetShopId) || null;
  const resolvedTargetShopId = resolvedTargetShop?.id || targetShopId;

  const [sellerOwnShop, setSellerOwnShop] = useState<{
    hasGst: boolean;
    hasEnrollmentId: boolean;
    name?: string;
    state?: string;
  } | null>(null);

  const effectiveShopHasGst: boolean | null =
    resolvedTargetShop && typeof resolvedTargetShop.hasGst === 'boolean'
      ? resolvedTargetShop.hasGst
      : sellerOwnShop
        ? sellerOwnShop.hasGst
        : null;

  // Auto-Save Draft Storage State (isolated per shopId in Admin mode so drafts never leak across shops)
  const DRAFT_STORAGE_KEY = productId
    ? `navya_product_draft_${productId}`
    : adminShopMode
      ? `jiivaakart_admin_product_draft_${resolvedTargetShopId || 'unselected'}`
      : 'navya_seller_product_draft';
  const [draftStatus, setDraftStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(null);
  const [hasRestoredDraft, setHasRestoredDraft] = useState(false);
  const [isDraftLoaded, setIsDraftLoaded] = useState(false);

  // AI Studio Photo Enhancer (Powered by Bria AI)
  const [isAiStudioModalOpen, setIsAiStudioModalOpen] = useState(false);
  const [aiStudioTargetUrl, setAiStudioTargetUrl] = useState<string | undefined>(undefined);

  // AI Description Generator State
  const [isGeneratingAiDesc, setIsGeneratingAiDesc] = useState(false);
  const [aiDescTone, setAiDescTone] = useState<'royal' | 'bullet' | 'seo'>('royal');
  const [previousDesc, setPreviousDesc] = useState<string | null>(null);
  const [aiGeneratedSuccess, setAiGeneratedSuccess] = useState(false);

  const handleOpenAiStudioModal = (imageUrl?: string) => {
    setAiStudioTargetUrl(imageUrl);
    setIsAiStudioModalOpen(true);
  };

  const handleApplyStudioEnhancedPhoto = async (file: File) => {
    await handleUploadMultipleImages([file]);
    showToast('Studio photo uploaded and added to gallery!', 'success');
  };

  // Multi-Category Selection State
  const initialCategoryIds: string[] = [];
  if (initialData?.categoryId) initialCategoryIds.push(initialData.categoryId);
  if (initialData?.category?.slug) initialCategoryIds.push(initialData.category.slug);
  if (initialData?.metaKeywords) {
    const parts = initialData.metaKeywords
      .split(',')
      .map((s: string) => s.trim())
      .filter(Boolean);
    parts.forEach((p: string) => {
      if (!initialCategoryIds.includes(p)) initialCategoryIds.push(p);
    });
  }

  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>(
    Array.from(new Set(initialCategoryIds.length > 0 ? initialCategoryIds : ['cat_women_sarees'])),
  );
  const [liveTopCandidates, setLiveTopCandidates] = useState<RankedCategoryCandidate[]>([]);
  const [liveSpotlightCurations, setLiveSpotlightCurations] = useState<SpotlightCurationItem[]>([]);
  const [extractedAttributes, setExtractedAttributes] = useState<ExtractedAttributes | null>(null);
  const [categorySearchQuery, setCategorySearchQuery] = useState('');
  const [isLiveCategorizing, setIsLiveCategorizing] = useState(false);
  const [hasManualCategorySelection, setHasManualCategorySelection] = useState<boolean>(
    Boolean(initialData),
  );

  const [formData, setFormData] = useState(() => getDefaultFormData(initialData));

  // Variant management state
  const initialVariants = initialData?.variants || [];
  const derivedInitialVariants = deriveVariantStateFromExisting(
    initialVariants,
    initialData?.color || '',
    initialData?.attributes?.size || '',
  );
  const initialSingleVariantRef = useRef<SingleVariantInput | null>(
    initialVariants.length === 1 ? initialVariants[0] : null,
  );

  const [variantMode, setVariantMode] = useState<VariantMode>(derivedInitialVariants.mode);
  const [singleSize, setSingleSize] = useState<string>(derivedInitialVariants.singleSize);
  const [singleColor, setSingleColor] = useState<string>(derivedInitialVariants.singleColor);
  const [singleCustomSizeInput, setSingleCustomSizeInput] = useState<string>('');
  const [singleCustomColorInput, setSingleCustomColorInput] = useState<string>('');
  const [selectedColors, setSelectedColors] = useState<string[]>(
    derivedInitialVariants.selectedColors,
  );
  const [colorPhotos, setColorPhotos] = useState<Record<string, string[]>>(() => {
    const initial: Record<string, string[]> = {};
    (initialVariants || []).forEach((v: any) => {
      const imgs = normalizeVariantImages(v);
      if (v.color && imgs.length > 0) {
        initial[v.color] = mergeUniqueVariantImages(initial[v.color] || [], imgs);
      }
    });
    return initial;
  });
  const [selectedSizes, setSelectedSizes] = useState<string[]>(
    derivedInitialVariants.selectedSizes,
  );
  const [customColorInput, setCustomColorInput] = useState('');
  const [customSizeInput, setCustomSizeInput] = useState('');
  const [variantUploadingIndex, setVariantUploadingIndex] = useState<number | null>(null);
  const [colorUploading, setColorUploading] = useState<string | null>(null);

  const allFlattenedCategories = getFlattenedCategoryOptions();

  // Active Category & Attribute Template Resolution
  const primaryCategoryId = selectedCategoryIds[0] || formData.categoryId || 'cat_women_sarees';
  const activeTemplate = useMemo(() => {
    return resolveAttributeTemplate(primaryCategoryId, formData.productType);
  }, [primaryCategoryId, formData.productType]);

  const isFootwearProduct = isFootwearSizeSystem(activeTemplate.sizeSystemId);
  const [footwearStandard, setFootwearStandard] = useState<FootwearStandard>(() =>
    inferFootwearStandardFromSizes(initialVariants.map((v: any) => v?.size || '')),
  );
  const [footwearAudience, setFootwearAudience] = useState<FootwearAudience>(() =>
    inferFootwearAudience(
      activeTemplate.sizeSystemId,
      initialData?.categoryId,
      initialData?.productType,
    ),
  );

  useEffect(() => {
    if (isFootwearSizeSystem(activeTemplate.sizeSystemId)) {
      setFootwearAudience(
        inferFootwearAudience(activeTemplate.sizeSystemId, primaryCategoryId, formData.productType),
      );
    }
  }, [activeTemplate.sizeSystemId, primaryCategoryId, formData.productType]);

  const activeSizeOptions = useMemo(() => {
    if (isFootwearProduct) {
      return getFootwearSizes(footwearAudience, footwearStandard);
    }
    return resolveSizeSystem(primaryCategoryId, formData.productType);
  }, [
    isFootwearProduct,
    footwearAudience,
    footwearStandard,
    primaryCategoryId,
    formData.productType,
  ]);

  // Derive initial department and subcategory from activeTemplate
  const currentHierarchy = useMemo(() => {
    for (const dept of CATEGORY_ENGINE_TAXONOMY) {
      for (const sub of dept.subCategories) {
        if (sub.productTypes.some((pt) => pt.id === activeTemplate.id)) {
          return { deptId: dept.id, subId: sub.id };
        }
      }
    }
    return {
      deptId: CATEGORY_ENGINE_TAXONOMY[0].id,
      subId: CATEGORY_ENGINE_TAXONOMY[0].subCategories[0].id,
    };
  }, [activeTemplate.id]);

  const [activeDeptId, setActiveDeptId] = useState<string>(currentHierarchy.deptId);
  const [activeSubId, setActiveSubId] = useState<string>(currentHierarchy.subId);

  useEffect(() => {
    setActiveDeptId(currentHierarchy.deptId);
    setActiveSubId(currentHierarchy.subId);
  }, [currentHierarchy.deptId, currentHierarchy.subId]);

  const currentDepartmentDef = useMemo(() => {
    return (
      CATEGORY_ENGINE_TAXONOMY.find((d) => d.id === activeDeptId) || CATEGORY_ENGINE_TAXONOMY[0]
    );
  }, [activeDeptId]);

  const currentSubCategoryDef = useMemo(() => {
    return (
      currentDepartmentDef.subCategories.find((s) => s.id === activeSubId) ||
      currentDepartmentDef.subCategories[0]
    );
  }, [currentDepartmentDef, activeSubId]);

  const resolveEngineHierarchy = (productTypeId?: string, categoryId?: string) => {
    const resolved = resolveAttributeTemplate(categoryId, productTypeId);
    for (const dept of CATEGORY_ENGINE_TAXONOMY) {
      for (const sub of dept.subCategories) {
        if (sub.productTypes.some((pt) => pt.id === resolved.id)) {
          return { deptId: dept.id, subId: sub.id, productTypeId: resolved.id };
        }
      }
    }
    return {
      deptId: CATEGORY_ENGINE_TAXONOMY[0].id,
      subId: CATEGORY_ENGINE_TAXONOMY[0].subCategories[0].id,
      productTypeId: resolved.id,
    };
  };

  const findMatchingCategoryForProductType = (newPtId: string) => {
    const PRODUCT_TYPE_TO_CATEGORY_MAP: Record<string, string> = {
      women_coords: 'cat_women_coord_sets',
      women_activewear: 'cat_women_activewear_sets',
      women_active_tops: 'cat_women_sports_tops',
      women_sleepwear: 'cat_women_night_suits',
      women_maternity: 'cat_women_maternity',
      women_clutches_potlis: 'cat_women_clutches',
      women_hair_accessories: 'cat_women_hair_acc',
      women_accessories_general: 'cat_women_all_accessories',
    };
    const mappedCatId = PRODUCT_TYPE_TO_CATEGORY_MAP[newPtId];
    if (mappedCatId) {
      const mapped = allFlattenedCategories.find((c: any) => c.id === mappedCatId);
      if (mapped) return mapped;
    }

    const exactMatch = allFlattenedCategories.find(
      (c: any) => c.id.toLowerCase() === `cat_${newPtId.toLowerCase()}`,
    );
    if (exactMatch) return exactMatch;

    const deptPrefix = newPtId.startsWith('men_')
      ? 'men'
      : newPtId.startsWith('women_')
        ? 'women'
        : newPtId.startsWith('kids_')
          ? 'kids'
          : '';
    const suffix = newPtId.replace(/^(men_|women_|kids_)/, '');

    if (deptPrefix) {
      const sameDeptMatch = allFlattenedCategories.find((c: any) => {
        const cid = c.id.toLowerCase();
        return (
          (cid.includes(`_${deptPrefix}_`) || cid.startsWith(`cat_${deptPrefix}_`)) &&
          (cid.includes(suffix) || suffix.includes(cid.replace(`cat_${deptPrefix}_`, '')))
        );
      });
      if (sameDeptMatch) return sameDeptMatch;
    }

    return allFlattenedCategories.find(
      (c: any) =>
        c.id.toLowerCase().includes(suffix) ||
        newPtId.includes(c.id.toLowerCase().replace('cat_', '')),
    );
  };

  const handleProductTypeChange = (
    newPtId: string,
    silent = false,
    options: { preserveExistingCategories?: boolean; skipCategorySync?: boolean } = {},
  ) => {
    const targetTemplate = resolveAttributeTemplate(undefined, newPtId);
    const targetSizes = resolveSizeSystem(undefined, newPtId);

    setFormData((prev) => ({
      ...prev,
      productType: newPtId,
    }));

    if (!options.skipCategorySync) {
      const matchingCat = findMatchingCategoryForProductType(newPtId);
      if (matchingCat) {
        setSelectedCategoryIds((prev) => {
          if (options.preserveExistingCategories) {
            return Array.from(new Set([matchingCat.id, ...prev]));
          }
          // Replace previous primary category tags while retaining spotlight curation tags
          const spotlightOnly = prev.filter((id) => id.startsWith('spot_'));
          return Array.from(new Set([matchingCat.id, ...spotlightOnly]));
        });
        setFormData((prev) => ({ ...prev, categoryId: matchingCat.id }));
      }
    }

    // Refresh selected sizes to align with newly selected category's size system
    const allFootwearSizes = getAllFootwearPresetSizes();
    const isTargetFootwear = isFootwearSizeSystem(targetTemplate.sizeSystemId);
    setSelectedSizes((prev) => {
      return prev.filter((sz) =>
        isTargetFootwear
          ? targetSizes.includes(sz) || allFootwearSizes.has(sz)
          : targetSizes.includes(sz),
      );
    });

    if (!silent) {
      showToast(`Attribute Template loaded: ${targetTemplate.name}`, 'success');
    }
  };

  // Live Pricing Floors & Auto-calculated Discount %
  const pricingFloors = useMemo(() => {
    const mrp = Number(formData.compareAtPrice);
    if (mrp > 0) {
      return CommissionService.calculatePricingFloors(mrp);
    }
    return null;
  }, [formData.compareAtPrice]);

  const discountDetails = useMemo(() => {
    const mrp = Number(formData.compareAtPrice);
    const selling = Number(formData.price);
    if (mrp > 0 && selling > 0 && mrp >= selling) {
      const disc = CommissionService.calculateDiscount(mrp, selling);
      const isIntegerPercent = disc.discountPercent % 1 === 0;
      const formattedPercent = isIntegerPercent
        ? `${disc.discountPercent}%`
        : `${disc.discountPercent.toFixed(2)}%`;
      return {
        ...disc,
        formattedPercent,
      };
    }
    return null;
  }, [formData.compareAtPrice, formData.price]);

  const discountPercent = discountDetails ? discountDetails.displayDiscountPercent : 0;

  useEffect(() => {
    const fetchCategories = async () => {
      try {
        const res = await fetch('/api/v1/categories');
        const data = await res.json();
        if (data.success && Array.isArray(data.data) && data.data.length > 0) {
          setCategories(data.data);
          setFormData((prev) =>
            prev.categoryId ? prev : { ...prev, categoryId: data.data[0].id },
          );
        }
      } catch (err: any) {
        console.error('Failed to fetch categories:', err);
      }
    };
    fetchCategories();
  }, []);

  // Sync form state when initialData is provided (e.g. from Server Component)
  useEffect(() => {
    if (!initialData) return;
    const loadedVariants = (initialData.variants || []).map((v: any) => ({
      ...v,
      imageUrl: v.imageUrl || (v.attributes as any)?.imageUrl || v.image || '',
    }));

    const inferredProductType =
      initialData.productType ||
      initialData.attributes?.productType ||
      resolveAttributeTemplate(initialData.categoryId, undefined).id;

    setFormData((prev) => ({
      ...prev,
      name: initialData.name || '',
      brand: initialData.brand || '',
      sku: initialData.sku || '',
      barcode: initialData.barcode || '',
      description: initialData.description || '',
      videoUrl: initialData.videoUrl || '',
      productType: inferredProductType,
      price: Number(initialData.price || 0),
      compareAtPrice: initialData.compareAtPrice ? Number(initialData.compareAtPrice) : 0,
      costPrice: initialData.costPrice ? Number(initialData.costPrice) : 0,
      taxGstRate:
        initialData.taxGstRate !== undefined && initialData.taxGstRate !== null
          ? Number(initialData.taxGstRate)
          : initialData.taxRate !== undefined && initialData.taxRate !== null
            ? Number(initialData.taxRate)
            : 5,
      hsnCode: initialData.hsnCode || '6204',
      stock: Number(initialData.stock || 0),
      lowStockThreshold: Number(initialData.lowStockThreshold || 5),
      weight: initialData.weight ? Number(initialData.weight) : 500,
      packageLength: initialData.packageLength ? Number(initialData.packageLength) : 30,
      packageWidth: initialData.packageWidth ? Number(initialData.packageWidth) : 25,
      packageHeight: initialData.packageHeight ? Number(initialData.packageHeight) : 5,
      countryOfOrigin: initialData.countryOfOrigin || 'India',
      manufacturerDetails: initialData.manufacturerDetails || 'JiivaaKart Artisan Partner, India',
      status: initialData.status || 'active',
      returnPolicyType: initialData.returnPolicyType || 'RETURN_AND_REPLACEMENT',
      paymentMode: (initialData.paymentMode || 'BOTH') as 'BOTH' | 'PREPAID_ONLY' | 'COD_ONLY',
      categoryId: initialData.categoryId || '',
      metaTitle: initialData.metaTitle || '',
      metaDescription: initialData.metaDescription || '',
      metaKeywords: initialData.metaKeywords || '',
      focusKeyword: initialData.focusKeyword || '',
      occasion: initialData.occasion || initialData.attributes?.occasion || '',
      color: initialData.color || '',
      fabric: initialData.fabric || initialData.attributes?.fabric || '',
      fit: initialData.fit || initialData.attributes?.fit || '',
      pattern: initialData.pattern || initialData.attributes?.pattern || '',
      sleeve: initialData.sleeve || initialData.attributes?.sleeve || '',
      neck: initialData.neck || initialData.attributes?.neck || '',
      attributes: initialData.attributes || {},
      images: (initialData.images || []).map((img: any, idx: number) => ({
        ...img,
        imageUrl:
          typeof img === 'string' ? img : (img.imageUrl || img.secureUrl || img.url || '').trim(),
        isPrimary: Boolean(img.isPrimary !== undefined ? img.isPrimary : idx === 0),
        sortOrder: img.sortOrder ?? idx,
      })),
      variants: loadedVariants,
    }));

    const catIds: string[] = [];
    if (initialData.categoryId) catIds.push(initialData.categoryId);
    if (initialData.category?.slug) catIds.push(initialData.category.slug);
    if (initialData.metaKeywords) {
      const parts = initialData.metaKeywords
        .split(',')
        .map((s: string) => s.trim())
        .filter(Boolean);
      parts.forEach((p: string) => {
        if (!catIds.includes(p)) catIds.push(p);
      });
    }
    if (catIds.length > 0) {
      setSelectedCategoryIds(Array.from(new Set(catIds)));
    }

    const derived = deriveVariantStateFromExisting(
      loadedVariants,
      initialData.color || '',
      initialData.attributes?.size || '',
    );
    initialSingleVariantRef.current = loadedVariants.length === 1 ? loadedVariants[0] : null;
    setVariantMode(derived.mode);
    setSingleSize(derived.singleSize);
    setSingleColor(derived.singleColor);
    setSelectedColors(derived.selectedColors);
    setSelectedSizes(derived.selectedSizes);

    if (loadedVariants.length > 0) {
      if (derived.selectedSizes.length > 0) {
        setFootwearStandard(inferFootwearStandardFromSizes(derived.selectedSizes));
      }
      const loadedColorPhotos: Record<string, string[]> = {};
      loadedVariants.forEach((v: any) => {
        const imgs = normalizeVariantImages(v);
        if (v.color && imgs.length > 0) {
          loadedColorPhotos[v.color] = mergeUniqueVariantImages(
            loadedColorPhotos[v.color] || [],
            imgs,
          );
        }
      });
      setColorPhotos(loadedColorPhotos);
    }
    setIsLoadingProduct(false);
  }, [initialData]);

  // Fetch current seller shop GST status when listing in Seller mode
  useEffect(() => {
    if (adminShopMode) return;
    let active = true;
    fetch('/api/v1/seller/shop', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !json?.success || !json.data) return;
        setSellerOwnShop({
          hasGst: Boolean(json.data.hasGst),
          hasEnrollmentId: Boolean(json.data.hasEnrollmentId),
          name: json.data.shop?.name,
          state: json.data.shop?.state,
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [adminShopMode]);

  // Enforce 0% GST in UI state whenever shop is confirmed Non-GST (Enrolment ID)
  useEffect(() => {
    if (effectiveShopHasGst === false) {
      setFormData((prev) => (prev.taxGstRate === 0 ? prev : { ...prev, taxGstRate: 0 }));
    } else if (effectiveShopHasGst === true && !productId) {
      setFormData((prev) => {
        if (prev.taxGstRate > 0) return prev;
        const rec = resolveRecommendedProductGst({
          name: prev.name,
          productType: prev.productType,
          price: prev.price,
        });
        return {
          ...prev,
          taxGstRate: rec.gstRate,
          hsnCode: prev.hsnCode || rec.hsnCode,
        };
      });
    }
  }, [effectiveShopHasGst, productId]);

  // Load Approved Shops when operating in Admin Shop-Locked Mode (Create new product for seller)
  useEffect(() => {
    if (!adminShopMode) return;
    let active = true;
    const fetchApprovedShops = async () => {
      setIsLoadingAdminShops(true);
      try {
        const res = await fetch('/api/v1/admin/shops?status=APPROVED&limit=100', {
          cache: 'no-store',
        });
        const json = await res.json().catch(() => null);
        if (active && res.ok && json?.success && Array.isArray(json.data?.shops)) {
          setAdminShops(json.data.shops);
        }
      } catch (err) {
        console.error('Failed to fetch approved shops for Admin listing:', err);
      } finally {
        if (active) setIsLoadingAdminShops(false);
      }
    };
    fetchApprovedShops();
    return () => {
      active = false;
    };
  }, [adminShopMode]);

  // Fetch product data if editing an existing product and initialData was not provided
  useEffect(() => {
    if (!productId || initialData) return;
    const fetchProductDetails = async () => {
      setIsLoadingProduct(true);
      try {
        const res = await fetch(`/api/v1/seller/products/${productId}`);
        const data = await res.json();
        if (data.success && data.data) {
          const prod = data.data;
          if (prod.shop) {
            setLockedProductShop({
              id: prod.shop.id,
              name: prod.shop.name,
              slug: prod.shop.slug || '',
              city: prod.shop.city || '',
              state: prod.shop.state || '',
              hasGst:
                typeof prod.shop.hasGst === 'boolean' ? prod.shop.hasGst : Boolean(prod.shop.gstin),
              status: prod.shop.status,
            });
            setTargetShopId(prod.shop.id);
          } else if (prod.shopId) {
            setTargetShopId(prod.shopId);
          }
          setAdminPublishStatus(prod.status === 'draft' ? 'draft' : 'active');
          const loadedVariants = (prod.variants || []).map((v: any) => {
            const imgs = normalizeVariantImages(v);
            return {
              ...v,
              imageUrl: imgs[0] || '',
              images: imgs,
            };
          });

          const inferredProductType =
            prod.productType ||
            prod.attributes?.productType ||
            resolveAttributeTemplate(prod.categoryId, undefined).id;

          setFormData((prev) => ({
            ...prev,
            name: prod.name || '',
            brand: prod.brand || '',
            sku: prod.sku || '',
            barcode: prod.barcode || '',
            description: prod.description || '',
            videoUrl: prod.videoUrl || '',
            productType: inferredProductType,
            price: Number(prod.price || 0),
            compareAtPrice: prod.compareAtPrice ? Number(prod.compareAtPrice) : 0,
            costPrice: prod.costPrice ? Number(prod.costPrice) : 0,
            taxGstRate:
              prod.taxGstRate !== undefined && prod.taxGstRate !== null
                ? Number(prod.taxGstRate)
                : prod.taxRate !== undefined && prod.taxRate !== null
                  ? Number(prod.taxRate)
                  : 5,
            hsnCode: prod.hsnCode || '6204',
            stock: Number(prod.stock || 0),
            lowStockThreshold: Number(prod.lowStockThreshold || 5),
            weight: prod.weight ? Number(prod.weight) : 500,
            packageLength: prod.packageLength ? Number(prod.packageLength) : 30,
            packageWidth: prod.packageWidth ? Number(prod.packageWidth) : 25,
            packageHeight: prod.packageHeight ? Number(prod.packageHeight) : 5,
            countryOfOrigin: prod.countryOfOrigin || 'India',
            manufacturerDetails: prod.manufacturerDetails || 'JiivaaKart Artisan Partner, India',
            status: prod.status || 'active',
            returnPolicyType: prod.returnPolicyType || 'RETURN_AND_REPLACEMENT',
            paymentMode: (prod.paymentMode || 'BOTH') as 'BOTH' | 'PREPAID_ONLY' | 'COD_ONLY',
            categoryId: prod.categoryId || '',
            metaTitle: prod.metaTitle || '',
            metaDescription: prod.metaDescription || '',
            metaKeywords: prod.metaKeywords || '',
            focusKeyword: prod.focusKeyword || '',
            occasion: prod.occasion || prod.attributes?.occasion || '',
            color: prod.color || '',
            fabric: prod.fabric || prod.attributes?.fabric || '',
            fit: prod.fit || prod.attributes?.fit || '',
            pattern: prod.pattern || prod.attributes?.pattern || '',
            sleeve: prod.sleeve || prod.attributes?.sleeve || '',
            neck: prod.neck || prod.attributes?.neck || '',
            attributes: prod.attributes || {},
            images: (() => {
              const raw = (prod.images || []).map((img: any, idx: number) => ({
                ...img,
                imageUrl:
                  typeof img === 'string'
                    ? img
                    : (img.imageUrl || img.secureUrl || img.url || '').trim(),
                isPrimary: Boolean(img.isPrimary !== undefined ? img.isPrimary : idx === 0),
                sortOrder: img.sortOrder ?? idx,
              }));
              const primaryIdx = raw.findIndex((img: any) => img.isPrimary);
              if (primaryIdx > 0) {
                const [primaryImg] = raw.splice(primaryIdx, 1);
                raw.unshift(primaryImg);
              } else if (raw.length > 0 && primaryIdx === -1) {
                raw[0].isPrimary = true;
              }
              return raw.map((img: any, idx: number) => ({
                ...img,
                isPrimary: idx === 0,
                sortOrder: idx,
              }));
            })(),
            variants: loadedVariants,
          }));

          const catIds: string[] = [];
          if (prod.categoryId) catIds.push(prod.categoryId);
          if (prod.category?.slug) catIds.push(prod.category.slug);
          if (prod.metaKeywords) {
            const parts = prod.metaKeywords
              .split(',')
              .map((s: string) => s.trim())
              .filter(Boolean);
            parts.forEach((p: string) => {
              if (!catIds.includes(p)) catIds.push(p);
            });
          }
          if (catIds.length > 0) {
            setSelectedCategoryIds(Array.from(new Set(catIds)));
          }

          const derived = deriveVariantStateFromExisting(
            loadedVariants,
            prod.color || '',
            prod.attributes?.size || '',
          );
          initialSingleVariantRef.current = loadedVariants.length === 1 ? loadedVariants[0] : null;
          setVariantMode(derived.mode);
          setSingleSize(derived.singleSize);
          setSingleColor(derived.singleColor);
          setSelectedColors(derived.selectedColors);
          setSelectedSizes(derived.selectedSizes);

          if (loadedVariants.length > 0) {
            if (derived.selectedSizes.length > 0) {
              setFootwearStandard(inferFootwearStandardFromSizes(derived.selectedSizes));
            }
            const loadedColorPhotos: Record<string, string[]> = {};
            loadedVariants.forEach((v: any) => {
              const imgs = normalizeVariantImages(v);
              if (v.color && imgs.length > 0) {
                loadedColorPhotos[v.color] = mergeUniqueVariantImages(
                  loadedColorPhotos[v.color] || [],
                  imgs,
                );
              }
            });
            setColorPhotos(loadedColorPhotos);
          }
        } else {
          showToast(data.message || 'Could not load product details.', 'error');
        }
      } catch (err) {
        console.error('Failed to load product details:', err);
        showToast('Failed to load product details.', 'error');
      } finally {
        setIsLoadingProduct(false);
      }
    };
    fetchProductDetails();
  }, [productId, initialData]);

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToastMessage({ type, text });
    setTimeout(() => setToastMessage(null), 5000);
  };

  // 1. Restore unsaved draft on initial mount (only when target shop is known in Admin mode)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (adminShopMode && !productId && !resolvedTargetShopId) {
      setIsDraftLoaded(true);
      return;
    }
    try {
      const rawDraft = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (rawDraft) {
        const parsed = JSON.parse(rawDraft);
        // Only auto-restore when creating a new product (not editing an existing catalog product)
        if (!productId && parsed && parsed.formData) {
          const hasContent = Boolean(
            (parsed.formData.name && parsed.formData.name.trim()) ||
            parsed.formData.price > 0 ||
            (parsed.formData.description && parsed.formData.description.trim()) ||
            (parsed.formData.images && parsed.formData.images.length > 0) ||
            (parsed.selectedColors && parsed.selectedColors.length > 0) ||
            (parsed.selectedSizes && parsed.selectedSizes.length > 0) ||
            (parsed.singleSize && parsed.singleSize.trim()) ||
            (parsed.singleColor && parsed.singleColor.trim()) ||
            (parsed.formData.attributes && Object.keys(parsed.formData.attributes).length > 0),
          );

          if (hasContent) {
            setFormData((prev) => ({
              ...prev,
              ...parsed.formData,
              attributes: { ...(prev.attributes || {}), ...(parsed.formData.attributes || {}) },
            }));
            if (
              Array.isArray(parsed.selectedCategoryIds) &&
              parsed.selectedCategoryIds.length > 0
            ) {
              setSelectedCategoryIds(parsed.selectedCategoryIds);
            }
            if (parsed.variantMode) setVariantMode(parsed.variantMode);
            if (typeof parsed.singleSize === 'string') {
              setSingleSize(parsed.singleSize);
              if (parsed.singleSize.trim()) {
                setFootwearStandard(inferFootwearStandardFromSizes([parsed.singleSize.trim()]));
              }
            }
            if (typeof parsed.singleColor === 'string') setSingleColor(parsed.singleColor);
            if (Array.isArray(parsed.selectedColors)) setSelectedColors(parsed.selectedColors);
            if (parsed.colorPhotos) setColorPhotos(normalizeColorPhotosMap(parsed.colorPhotos));
            if (Array.isArray(parsed.selectedSizes)) {
              setSelectedSizes(parsed.selectedSizes);
              if (parsed.selectedSizes.length > 0) {
                setFootwearStandard(inferFootwearStandardFromSizes(parsed.selectedSizes));
              }
            }
            if (parsed.customColorInput) setCustomColorInput(parsed.customColorInput);
            if (parsed.customSizeInput) setCustomSizeInput(parsed.customSizeInput);

            setHasRestoredDraft(true);
            setLastSavedTime(parsed.savedDisplayTime || 'earlier session');
            setDraftStatus('saved');
          }
        }
      }
    } catch (e) {
      console.warn('Failed to restore draft from localStorage:', e);
    } finally {
      setIsDraftLoaded(true);
    }
  }, [DRAFT_STORAGE_KEY, productId, adminShopMode, resolvedTargetShopId]);

  // 2. Auto-save draft changes to localStorage (debounced 1000ms)
  useEffect(() => {
    if (!isDraftLoaded || typeof window === 'undefined' || productId) return;
    if (adminShopMode && !resolvedTargetShopId) return;

    const hasContent = Boolean(
      formData.name.trim() ||
      formData.description.trim() ||
      formData.price > 0 ||
      formData.brand.trim() ||
      formData.sku.trim() ||
      (formData.images && formData.images.length > 0) ||
      selectedColors.length > 0 ||
      selectedSizes.length > 0 ||
      singleSize.trim().length > 0 ||
      singleColor.trim().length > 0 ||
      (formData.attributes && Object.keys(formData.attributes).length > 0),
    );

    if (!hasContent) return;

    setDraftStatus('saving');

    const timer = setTimeout(() => {
      try {
        const now = new Date();
        const displayTime = new Intl.DateTimeFormat('en-IN', {
          hour: 'numeric',
          minute: 'numeric',
          hour12: true,
        }).format(now);

        const safeImages = (formData.images || [])
          .filter((img: any) => {
            const url = typeof img === 'string' ? img : img.imageUrl || '';
            return !(url.startsWith('data:') && url.length > 250000);
          })
          .map((img: any, idx: number) => ({
            imageUrl: typeof img === 'string' ? img : img.imageUrl || '',
            altText: img.altText || '',
            isPrimary: Boolean(img.isPrimary !== undefined ? img.isPrimary : idx === 0),
            sortOrder: img.sortOrder ?? idx,
          }));

        const draftPayload = {
          formData: {
            ...formData,
            images: safeImages,
          },
          selectedCategoryIds,
          variantMode,
          singleSize,
          singleColor,
          selectedColors,
          colorPhotos,
          selectedSizes,
          customColorInput,
          customSizeInput,
          savedAt: now.toISOString(),
          savedDisplayTime: displayTime,
        };

        localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draftPayload));
        setLastSavedTime(displayTime);
        setDraftStatus('saved');
      } catch (err) {
        console.warn('Auto-save to localStorage quota exceeded or failed:', err);
        setDraftStatus('idle');
      }
    }, 1000);

    return () => clearTimeout(timer);
  }, [
    isDraftLoaded,
    DRAFT_STORAGE_KEY,
    productId,
    adminShopMode,
    resolvedTargetShopId,
    formData,
    selectedCategoryIds,
    variantMode,
    singleSize,
    singleColor,
    selectedColors,
    colorPhotos,
    selectedSizes,
    customColorInput,
    customSizeInput,
  ]);

  // 3. Instant emergency save before window/tab close
  useEffect(() => {
    if (typeof window === 'undefined' || productId) return;
    if (adminShopMode && !resolvedTargetShopId) return;

    const handleBeforeUnload = () => {
      try {
        const hasContent = Boolean(
          formData.name.trim() ||
          formData.description.trim() ||
          formData.price > 0 ||
          (formData.images && formData.images.length > 0) ||
          (formData.attributes && Object.keys(formData.attributes).length > 0),
        );
        if (hasContent) {
          const now = new Date();
          const displayTime = new Intl.DateTimeFormat('en-IN', {
            hour: 'numeric',
            minute: 'numeric',
            hour12: true,
          }).format(now);

          const safeImages = (formData.images || [])
            .filter((img: any) => {
              const url = typeof img === 'string' ? img : img.imageUrl || '';
              return !(url.startsWith('data:') && url.length > 250000);
            })
            .map((img: any, idx: number) => ({
              imageUrl: typeof img === 'string' ? img : img.imageUrl || '',
              altText: img.altText || '',
              isPrimary: Boolean(img.isPrimary !== undefined ? img.isPrimary : idx === 0),
              sortOrder: img.sortOrder ?? idx,
            }));

          const draftPayload = {
            formData: {
              ...formData,
              images: safeImages,
            },
            selectedCategoryIds,
            variantMode,
            singleSize,
            singleColor,
            selectedColors,
            colorPhotos,
            selectedSizes,
            customColorInput,
            customSizeInput,
            savedAt: now.toISOString(),
            savedDisplayTime: displayTime,
          };
          localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draftPayload));
        }
      } catch (e) {}
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [
    DRAFT_STORAGE_KEY,
    productId,
    adminShopMode,
    resolvedTargetShopId,
    formData,
    selectedCategoryIds,
    variantMode,
    singleSize,
    singleColor,
    selectedColors,
    colorPhotos,
    selectedSizes,
    customColorInput,
    customSizeInput,
  ]);

  const handleClearDraft = () => {
    if (confirm('Are you sure you want to clear your saved draft and reset the form?')) {
      try {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch (e) {}
      setFormData(getDefaultFormData(initialData));
      setSelectedCategoryIds(['cat_women_sarees']);
      setHasManualCategorySelection(Boolean(initialData));
      initialSingleVariantRef.current = null;
      setVariantMode('NONE');
      setSingleSize('');
      setSingleColor('');
      setSingleCustomSizeInput('');
      setSingleCustomColorInput('');
      setSelectedColors([]);
      setColorPhotos({});
      setSelectedSizes([]);
      setCustomColorInput('');
      setCustomSizeInput('');
      setHasRestoredDraft(false);
      setLastSavedTime(null);
      setDraftStatus('idle');
      showToast('Draft cleared. Form has been reset.', 'success');
    }
  };

  const toggleCategory = (catId: string) => {
    setHasManualCategorySelection(true);
    setSelectedCategoryIds((prev) => {
      const next = prev.includes(catId) ? prev.filter((id) => id !== catId) : [...prev, catId];
      if (next.length > 0) {
        setFormData((fd) => ({ ...fd, categoryId: next[0] }));
      } else {
        setFormData((fd) => ({ ...fd, categoryId: '' }));
      }
      return next;
    });
  };

  const removeCategory = (catId: string) => {
    setHasManualCategorySelection(true);
    setSelectedCategoryIds((prev) => {
      const next = prev.filter((id) => id !== catId);
      if (next.length > 0) {
        setFormData((fd) => ({ ...fd, categoryId: next[0] }));
      } else {
        setFormData((fd) => ({ ...fd, categoryId: '' }));
      }
      return next;
    });
  };

  const applyCategorizationResult = (res: ReturnType<typeof autoCategorizeProduct>) => {
    setSelectedCategoryIds(res.categoryIds);
    if (res.categoryIds.length > 0) {
      setFormData((fd) => ({ ...fd, categoryId: res.primaryCategoryId || res.categoryIds[0] }));
    }

    const deptGroup = res.departmentGroup || 'group_women';
    setSelectedMainCat(deptGroup);
    const found = CATEGORY_TAXONOMY.find((c) => c.id === deptGroup);
    if (found && found.sections.length > 0) {
      setSelectedSectionId(found.sections[0].id);
    }

    const hierarchy = resolveEngineHierarchy(res.suggestedProductType, res.primaryCategoryId);
    setActiveDeptId(hierarchy.deptId);
    setActiveSubId(hierarchy.subId);

    if (res.suggestedProductType) {
      handleProductTypeChange(res.suggestedProductType, true, { skipCategorySync: true });
    }
  };

  // Live As-You-Type Smart Categorization & Attribute Extraction
  useEffect(() => {
    const title = (formData.name || '').trim();
    if (title.length < 3) {
      setLiveTopCandidates([]);
      setLiveSpotlightCurations([]);
      setExtractedAttributes(null);
      return;
    }

    setIsLiveCategorizing(true);
    const timer = setTimeout(() => {
      const manualGender =
        hasManualCategorySelection &&
        (activeDeptId === 'dept_men' || selectedMainCat === 'group_men')
          ? 'men'
          : hasManualCategorySelection &&
              (activeDeptId === 'dept_kids' || selectedMainCat === 'group_kids')
            ? 'kids'
            : hasManualCategorySelection &&
                (activeDeptId === 'dept_women' || selectedMainCat === 'group_women')
              ? 'women'
              : undefined;

      const res = autoCategorizeProduct({
        name: formData.name,
        description: formData.description,
        price: Number(formData.price),
        compareAtPrice: formData.compareAtPrice ? Number(formData.compareAtPrice) : undefined,
        fabric: formData.fabric,
        occasion: formData.occasion,
        gender: manualGender,
      });

      setLiveTopCandidates(res.topCandidates || []);
      setLiveSpotlightCurations(res.spotlightCurations || []);
      setExtractedAttributes(res.extractedAttributes || null);

      if (
        !hasManualCategorySelection &&
        res.topCandidates.length > 0 &&
        res.topCandidates[0].score >= 55
      ) {
        applyCategorizationResult(res);
      }

      setIsLiveCategorizing(false);
    }, 280);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    formData.name,
    formData.description,
    formData.price,
    formData.compareAtPrice,
    formData.fabric,
    formData.occasion,
    hasManualCategorySelection,
    activeDeptId,
    selectedMainCat,
  ]);

  const handleApplyCandidate = (candidate: RankedCategoryCandidate) => {
    setHasManualCategorySelection(true);
    // 1. Assign primary category and retain non-conflicting spotlight/tags
    setSelectedCategoryIds((prev) => {
      const spotIds = prev.filter((id) => id.startsWith('spot_'));
      return Array.from(new Set([candidate.categoryId, ...spotIds]));
    });
    setFormData((prev) => ({
      ...prev,
      categoryId: candidate.categoryId,
    }));

    // 2. Synchronize Department & Subcategory accurately (including Footwear & Accessories)
    const hierarchy = resolveEngineHierarchy(candidate.suggestedProductType, candidate.categoryId);
    setActiveDeptId(hierarchy.deptId);
    setActiveSubId(hierarchy.subId);

    // 3. Synchronize Category Mapping browser tabs
    setSelectedMainCat(candidate.departmentGroup);
    const foundMain = CATEGORY_TAXONOMY.find((c) => c.id === candidate.departmentGroup);
    if (foundMain && foundMain.sections.length > 0) {
      setSelectedSectionId(foundMain.sections[0].id);
    }

    // 4. Synchronize Product Type & Garment Template
    handleProductTypeChange(candidate.suggestedProductType, true, { skipCategorySync: true });

    showToast(`✓ Applied "${candidate.name}" (${candidate.matchPercentage}% match)`, 'success');
  };

  const handleApplyExtractedAttributes = () => {
    if (!extractedAttributes) return;
    setFormData((prev) => ({
      ...prev,
      fabric: extractedAttributes.fabric || prev.fabric,
      pattern: extractedAttributes.pattern || prev.pattern,
      sleeve: extractedAttributes.sleeve || prev.sleeve,
      taxGstRate:
        effectiveShopHasGst === false
          ? 0
          : extractedAttributes.suggestedGstRate
            ? extractedAttributes.suggestedGstRate
            : prev.taxGstRate,
      hsnCode: extractedAttributes.suggestedHsnCode || prev.hsnCode,
    }));
    showToast('✓ Auto-filled fabric, pattern & tax details from title!', 'success');
  };

  const toggleSpotlightTag = (spotId: string) => {
    setSelectedCategoryIds((prev) =>
      prev.includes(spotId) ? prev.filter((id) => id !== spotId) : [...prev, spotId],
    );
  };

  const handleAutoDetectCategories = () => {
    if (!formData.name.trim()) {
      showToast('Please enter a Product Name first to auto-detect categories.', 'error');
      if (typeof document !== 'undefined') {
        const titleInput = document.querySelector<HTMLInputElement>(
          'input[placeholder*="Royal Blue"]',
        );
        titleInput?.focus();
      }
      return;
    }

    setHasManualCategorySelection(false);

    const res = autoCategorizeProduct({
      name: formData.name,
      description: formData.description,
      price: Number(formData.price),
      compareAtPrice: formData.compareAtPrice ? Number(formData.compareAtPrice) : undefined,
      fabric: formData.fabric,
      occasion: formData.occasion,
    });

    applyCategorizationResult(res);
    const deptGroup = res.departmentGroup || 'group_women';

    setLiveTopCandidates(res.topCandidates || []);
    setLiveSpotlightCurations(res.spotlightCurations || []);
    setExtractedAttributes(res.extractedAttributes || null);

    showToast(
      `Auto-detected ${res.categoryIds.length} categories for ${
        deptGroup === 'group_men'
          ? 'Men'
          : deptGroup === 'group_kids'
            ? 'Kids'
            : deptGroup === 'group_footwear'
              ? 'Footwear'
              : deptGroup === 'group_accessories'
                ? 'Accessories'
                : 'Women'
      } & set template to "${res.matchedLabels[0] || 'Garment'}"`,
      'success',
    );
  };

  const handleGenerateAiDescription = async () => {
    if (!formData.name.trim()) {
      showToast(
        'Please enter a Product Name first so AI knows what garment you are listing.',
        'error',
      );
      if (typeof document !== 'undefined') {
        const titleInput = document.querySelector<HTMLInputElement>(
          'input[placeholder*="Royal Blue"]',
        );
        titleInput?.focus();
      }
      return;
    }

    setIsGeneratingAiDesc(true);
    try {
      if (formData.description.trim()) {
        setPreviousDesc(formData.description);
      }

      const res = await fetch('/api/v1/seller/ai/generate-description', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: formData.name,
          brand: formData.brand.trim(),
          shopId: resolvedTargetShopId || initialData?.shopId || undefined,
          shopName: resolvedTargetShop?.name || initialData?.shop?.name || undefined,
          category: activeTemplate?.name || selectedCategoryIds[0] || 'Ethnic Wear',
          department: activeDeptId,
          fabric:
            formData.fabric ||
            (formData as any).fabric_type ||
            formData.attributes?.fabric ||
            formData.attributes?.fabric_type,
          pattern:
            formData.pattern ||
            (formData as any).work_type ||
            formData.attributes?.pattern ||
            formData.attributes?.work_type,
          color:
            selectedColors.length > 0
              ? selectedColors.join(', ')
              : singleColor.trim() || formData.color,
          variantColors:
            selectedColors.length > 0
              ? selectedColors
              : singleColor.trim()
                ? [singleColor.trim()]
                : undefined,
          occasion: formData.occasion || formData.attributes?.occasion,
          attributes: formData.attributes,
          currentDescription: formData.description,
          tone: aiDescTone,
        }),
      });

      const data = await res.json();
      if (data.success && data.data?.description) {
        setFormData((prev) => ({
          ...prev,
          description: data.data.description,
          color: prev.color || data.data.extractedColor || prev.color,
          fabric: prev.fabric || data.data.extractedMaterial || prev.fabric,
          pattern: prev.pattern || data.data.extractedPattern || prev.pattern,
          metaDescription: prev.metaDescription || data.data.metaDescription || '',
          metaKeywords: prev.metaKeywords || data.data.keywords || '',
        }));
        setAiGeneratedSuccess(true);
        showToast('AI Product Description generated successfully!', 'success');
      } else {
        showToast(data.message || 'Could not generate description. Please try again.', 'error');
      }
    } catch (err: any) {
      console.error('AI Description error:', err);
      showToast(err.message || 'Error generating AI description.', 'error');
    } finally {
      setIsGeneratingAiDesc(false);
    }
  };

  const handleMainCategoryChange = (mainId: string) => {
    setSelectedMainCat(mainId);
    const found = CATEGORY_TAXONOMY.find((c) => c.id === mainId);
    if (found && found.sections.length > 0) {
      setSelectedSectionId(found.sections[0].id);
    }
    // Synchronize Step 1 Department in Category Engine
    if (mainId === 'group_men') {
      setActiveDeptId('dept_men');
      const dept = CATEGORY_ENGINE_TAXONOMY.find((d) => d.id === 'dept_men');
      if (dept && dept.subCategories.length > 0) {
        setActiveSubId(dept.subCategories[0].id);
        if (dept.subCategories[0].productTypes.length > 0) {
          handleProductTypeChange(dept.subCategories[0].productTypes[0].id, true);
        }
      }
    } else if (mainId === 'group_kids') {
      setActiveDeptId('dept_kids');
      const dept = CATEGORY_ENGINE_TAXONOMY.find((d) => d.id === 'dept_kids');
      if (dept && dept.subCategories.length > 0) {
        setActiveSubId(dept.subCategories[0].id);
        if (dept.subCategories[0].productTypes.length > 0) {
          handleProductTypeChange(dept.subCategories[0].productTypes[0].id, true);
        }
      }
    } else if (mainId === 'group_footwear') {
      setActiveDeptId('group_footwear');
      const dept = CATEGORY_ENGINE_TAXONOMY.find((d) => d.id === 'group_footwear');
      if (dept && dept.subCategories.length > 0) {
        setActiveSubId(dept.subCategories[0].id);
        if (dept.subCategories[0].productTypes.length > 0) {
          handleProductTypeChange(dept.subCategories[0].productTypes[0].id, true);
        }
      }
    } else if (mainId === 'group_accessories') {
      setActiveDeptId('group_accessories');
      const dept = CATEGORY_ENGINE_TAXONOMY.find((d) => d.id === 'group_accessories');
      if (dept && dept.subCategories.length > 0) {
        setActiveSubId(dept.subCategories[0].id);
        if (dept.subCategories[0].productTypes.length > 0) {
          handleProductTypeChange(dept.subCategories[0].productTypes[0].id, true);
        }
      }
    } else if (mainId === 'group_women') {
      setActiveDeptId('dept_women');
      const dept = CATEGORY_ENGINE_TAXONOMY.find((d) => d.id === 'dept_women');
      if (dept && dept.subCategories.length > 0) {
        setActiveSubId(dept.subCategories[0].id);
        if (dept.subCategories[0].productTypes.length > 0) {
          handleProductTypeChange(dept.subCategories[0].productTypes[0].id, true);
        }
      }
    }
  };

  const handleUploadMultipleImages = async (files: File[]) => {
    const imageFiles = files.filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) return;

    const newQueueItems = imageFiles.map((file) => ({
      id: `${file.name}-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));

    setUploadingQueue((prev) => [...prev, ...newQueueItems]);

    await Promise.all(
      newQueueItems.map(async (item) => {
        try {
          const fileToUpload = await compressImageFile(item.file);
          const uploadFormData = new FormData();
          uploadFormData.append('file', fileToUpload);

          const res = await fetch('/api/v1/upload?folder=seller_products', {
            method: 'POST',
            body: uploadFormData,
          });

          const rawText = await res.text();
          let data: any;
          try {
            data = JSON.parse(rawText);
          } catch {
            if (res.status === 413 || rawText.toLowerCase().includes('request entity too large')) {
              throw new Error(
                `Photo "${item.file.name}" exceeds the allowed upload size. Please select a smaller photo.`,
              );
            }
            throw new Error(rawText || `Upload failed with status ${res.status}`);
          }
          if (!data.success || !data.data?.[0]?.secureUrl) {
            throw new Error(data.message || `Failed to upload ${item.file.name}`);
          }

          const uploadRes = data.data[0];
          const secureUrl = uploadRes.secureUrl || uploadRes.url || '';

          setFormData((prev) => {
            const isFirstImage = prev.images.length === 0;
            const updatedImages = [
              ...prev.images,
              {
                imageUrl: secureUrl,
                publicId: uploadRes.publicId,
                isPrimary: isFirstImage,
                sortOrder: prev.images.length,
              },
            ];

            return {
              ...prev,
              images: updatedImages,
            };
          });

          showToast(`Uploaded "${item.file.name}" successfully!`, 'success');
        } catch (err: any) {
          showToast(err.message || `Error uploading ${item.file.name}`, 'error');
        } finally {
          URL.revokeObjectURL(item.previewUrl);
          setUploadingQueue((prev) => prev.filter((q) => q.id !== item.id));
        }
      }),
    );
  };

  const handleRemoveImage = (index: number) => {
    setFormData((prev) => {
      const remaining = prev.images.filter((_: any, i: number) => i !== index);
      const reindexed = remaining.map((img: any, i: number) => ({
        ...img,
        isPrimary: i === 0,
        sortOrder: i,
      }));
      return { ...prev, images: reindexed };
    });
  };

  const handleSetPrimaryImage = (index: number) => {
    setFormData((prev) => {
      const currentImages = [...prev.images];
      if (index < 0 || index >= currentImages.length) return prev;
      const [selectedImg] = currentImages.splice(index, 1);
      const reorderedImages = [selectedImg, ...currentImages].map((img: any, i: number) => ({
        ...img,
        isPrimary: i === 0,
        sortOrder: i,
      }));
      const selectedImgUrl = selectedImg?.imageUrl;
      return {
        ...prev,
        images: reorderedImages,
        variants: prev.variants.map((v: any) => {
          if (!v.imageUrl && selectedImgUrl) {
            return { ...v, imageUrl: selectedImgUrl };
          }
          return v;
        }),
      };
    });
  };

  const uploadImageFilesToCloud = async (files: File[]): Promise<string[]> => {
    const validFiles = files.filter((f) => f && f.type.startsWith('image/'));
    if (validFiles.length === 0) return [];

    const uploadedUrls: string[] = [];
    let failedCount = 0;

    await Promise.all(
      validFiles.map(async (file) => {
        try {
          const fileToUpload = await compressImageFile(file);
          const uploadData = new FormData();
          uploadData.append('file', fileToUpload);
          const res = await fetch('/api/v1/upload?folder=seller_products', {
            method: 'POST',
            body: uploadData,
          });
          const rawText = await res.text();
          let data: any;
          try {
            data = JSON.parse(rawText);
          } catch {
            if (res.status === 413 || rawText.toLowerCase().includes('request entity too large')) {
              throw new Error(
                'Photo exceeds the allowed upload size. Please select a smaller photo.',
              );
            }
            throw new Error(rawText || `Upload failed with status ${res.status}`);
          }
          const uploadedUrl =
            data.data?.[0]?.secureUrl ||
            data.data?.[0]?.url ||
            data.data?.secureUrl ||
            data.data?.url ||
            data.data?.secure_url;

          if (data.success && uploadedUrl) {
            uploadedUrls.push(uploadedUrl);
          } else {
            failedCount += 1;
          }
        } catch {
          failedCount += 1;
        }
      }),
    );

    if (failedCount > 0 && uploadedUrls.length === 0) {
      showToast('Server error: please try again after sometime', 'error');
    } else if (failedCount > 0) {
      showToast(
        `${uploadedUrls.length} photo(s) uploaded, ${failedCount} failed. Please retry failed files.`,
        'error',
      );
    }

    return uploadedUrls;
  };

  const updateVariantImagesAt = (index: number, nextImages: string[]) => {
    const targetVariant = formData.variants[index];
    const targetColor = targetVariant?.color;

    if (targetColor && variantMode === 'COLOR_ONLY') {
      setColorPhotos((cp) => {
        const next = { ...cp };
        if (nextImages.length > 0) next[targetColor] = nextImages;
        else delete next[targetColor];
        return next;
      });
    }

    setFormData((prev) => ({
      ...prev,
      variants: prev.variants.map((v: any, i: number) =>
        i === index ? { ...v, images: nextImages, imageUrl: nextImages[0] || '' } : v,
      ),
    }));
  };

  // Upload one or more photos specifically for a variant row
  const handleVariantImagesUpload = async (index: number, files: File[]) => {
    if (!files || files.length === 0) return;
    setVariantUploadingIndex(index);
    try {
      const uploadedUrls = await uploadImageFilesToCloud(files);
      if (uploadedUrls.length > 0) {
        const currentImgs = normalizeVariantImages(formData.variants[index]);
        const nextImages = mergeUniqueVariantImages(currentImgs, uploadedUrls);
        updateVariantImagesAt(index, nextImages);
        showToast(
          `${uploadedUrls.length} variant photo${uploadedUrls.length > 1 ? 's' : ''} uploaded!`,
          'success',
        );
      }
    } finally {
      setVariantUploadingIndex(null);
    }
  };

  const handleToggleGalleryImageForVariant = (index: number, imageUrl: string) => {
    const cleanUrl = imageUrl.trim();
    if (!cleanUrl) return;
    const currentImgs = normalizeVariantImages(formData.variants[index]);
    const exists = currentImgs.includes(cleanUrl);
    const nextImages = exists
      ? removeVariantImageAt(currentImgs, cleanUrl)
      : mergeUniqueVariantImages(currentImgs, [cleanUrl]);
    updateVariantImagesAt(index, nextImages);
    showToast(exists ? 'Removed photo from variant' : 'Added gallery photo to variant!', 'success');
  };

  const handleSetPrimaryVariantImage = (index: number, imageUrl: string) => {
    const currentImgs = normalizeVariantImages(formData.variants[index]);
    const nextImages = reorderPrimaryVariantImage(currentImgs, imageUrl);
    updateVariantImagesAt(index, nextImages);
    showToast('Updated main photo for this variant!', 'success');
  };

  const handleRemoveVariantImage = (index: number, imageUrl: string) => {
    const currentImgs = normalizeVariantImages(formData.variants[index]);
    const nextImages = removeVariantImageAt(currentImgs, imageUrl);
    updateVariantImagesAt(index, nextImages);
    showToast('Removed variant photo');
  };

  const handleCopyVariantPhotosToAll = (sourceIndex: number) => {
    const sourceImgs = normalizeVariantImages(formData.variants[sourceIndex]);
    if (sourceImgs.length === 0) return;
    setFormData((prev) => ({
      ...prev,
      variants: prev.variants.map((v: any) => ({
        ...v,
        images: [...sourceImgs],
        imageUrl: sourceImgs[0] || '',
      })),
    }));
    showToast(`Copied ${sourceImgs.length} photo(s) to all sizes!`, 'success');
  };

  // Re-build variant combinations
  const rebuildVariants = (
    mode: VariantMode,
    colors: string[],
    sizes: string[],
    basePrice: number,
    baseStock: number,
  ) => {
    if (mode === 'NONE') {
      setFormData((prev) => ({ ...prev, variants: [] }));
      return;
    }

    const newVariants: any[] = [];

    if (mode === 'SIZE_ONLY') {
      sizes.forEach((sz) => {
        const existing = formData.variants.find((v: any) => v.size === sz && !v.color);
        const existingImgs = normalizeVariantImages(existing);
        newVariants.push({
          size: sz,
          color: '',
          price: existing?.price ?? basePrice ?? 0,
          stock: existing?.stock ?? baseStock ?? 10,
          sku: existing?.sku || '',
          images: existingImgs,
          imageUrl: existingImgs[0] || '',
        });
      });
    } else if (mode === 'COLOR_ONLY') {
      colors.forEach((clr) => {
        const existing = formData.variants.find((v: any) => v.color === clr && !v.size);
        const colorExisting = formData.variants.find(
          (v: any) => v.color === clr && normalizeVariantImages(v).length > 0,
        );
        const imgs =
          normalizeVariantImages(existing).length > 0
            ? normalizeVariantImages(existing)
            : colorPhotos[clr]?.length
              ? colorPhotos[clr]
              : normalizeVariantImages(colorExisting);
        newVariants.push({
          size: '',
          color: clr,
          price: existing?.price ?? basePrice ?? 0,
          stock: existing?.stock ?? baseStock ?? 10,
          sku: existing?.sku || '',
          images: imgs,
          imageUrl: imgs[0] || '',
        });
      });
    } else if (mode === 'SIZE_AND_COLOR') {
      colors.forEach((clr) => {
        const colorExisting = formData.variants.find(
          (v: any) => v.color === clr && normalizeVariantImages(v).length > 0,
        );
        const sharedColorImgs =
          colorPhotos[clr]?.length > 0 ? colorPhotos[clr] : normalizeVariantImages(colorExisting);
        sizes.forEach((sz) => {
          const existing = formData.variants.find((v: any) => v.color === clr && v.size === sz);
          const existingImgs = normalizeVariantImages(existing);
          const imgs = existingImgs.length > 0 ? existingImgs : sharedColorImgs;
          newVariants.push({
            size: sz,
            color: clr,
            price: existing?.price ?? basePrice ?? 0,
            stock: existing?.stock ?? baseStock ?? 10,
            sku: existing?.sku || '',
            images: imgs,
            imageUrl: imgs[0] || '',
          });
        });
      });
    }

    const totalStock = newVariants.reduce((sum, v) => sum + Number(v.stock || 0), 0);

    setFormData((prev) => ({
      ...prev,
      variants: newVariants,
      stock: totalStock > 0 ? totalStock : prev.stock,
    }));
  };

  // Toggle specific color availability within a size (User's Core Requirement)
  const handleToggleColorForSize = (size: string, color: string) => {
    const exists = formData.variants.some((v: any) => v.size === size && v.color === color);
    if (exists) {
      const updated = formData.variants.filter((v: any) => !(v.size === size && v.color === color));
      const totalStock = updated.reduce((sum: number, v: any) => sum + Number(v.stock || 0), 0);
      setFormData((prev) => ({
        ...prev,
        variants: updated,
        stock: totalStock > 0 ? totalStock : prev.stock,
      }));
    } else {
      const colorExisting = formData.variants.find(
        (v: any) => v.color === color && normalizeVariantImages(v).length > 0,
      );
      const imgs =
        colorPhotos[color]?.length > 0 ? colorPhotos[color] : normalizeVariantImages(colorExisting);
      const newVariant = {
        size,
        color,
        price: Number(formData.price) || 0,
        stock: 10,
        sku: '',
        images: imgs,
        imageUrl: imgs[0] || '',
      };
      const updated = [...formData.variants, newVariant];
      const totalStock = updated.reduce((sum: number, v: any) => sum + Number(v.stock || 0), 0);
      setFormData((prev) => ({
        ...prev,
        variants: updated,
        stock: totalStock,
      }));
    }
  };

  const handleApplyAllColorsToAllSizes = () => {
    if (selectedColors.length === 0 || selectedSizes.length === 0) {
      showToast('Please select at least 1 size and 1 color first.', 'error');
      return;
    }
    const newVariants: any[] = [];
    selectedSizes.forEach((sz) => {
      selectedColors.forEach((clr) => {
        const existing = formData.variants.find((v: any) => v.size === sz && v.color === clr);
        const colorExisting = formData.variants.find(
          (v: any) => v.color === clr && normalizeVariantImages(v).length > 0,
        );
        const existingImgs = normalizeVariantImages(existing);
        const imgs =
          existingImgs.length > 0
            ? existingImgs
            : colorPhotos[clr]?.length > 0
              ? colorPhotos[clr]
              : normalizeVariantImages(colorExisting);
        newVariants.push({
          size: sz,
          color: clr,
          price: existing?.price ?? Number(formData.price) ?? 0,
          stock: existing?.stock ?? 10,
          sku: existing?.sku || '',
          images: imgs,
          imageUrl: imgs[0] || '',
        });
      });
    });
    const totalStock = newVariants.reduce((sum: number, v: any) => sum + Number(v.stock || 0), 0);
    setFormData((prev) => ({
      ...prev,
      variants: newVariants,
      stock: totalStock,
    }));
    showToast('Applied all selected colors across all sizes!', 'success');
  };

  const handleApplyBasePriceToAllVariants = () => {
    const base = Number(formData.price) || 0;
    if (base <= 0) {
      showToast('Please enter a valid Selling Price in Section 3 (Pricing) first.', 'error');
      return;
    }
    setFormData((prev) => ({
      ...prev,
      variants: prev.variants.map((v: any) => ({ ...v, price: base })),
    }));
    showToast(`Updated all variant prices to ₹${base}!`, 'success');
  };

  const updateColorPhotosList = (color: string, nextImages: string[]) => {
    setColorPhotos((prev) => {
      const next = { ...prev };
      if (nextImages.length > 0) next[color] = nextImages;
      else delete next[color];
      return next;
    });
    setFormData((prev) => ({
      ...prev,
      variants: prev.variants.map((v: any) =>
        v.color === color ? { ...v, images: nextImages, imageUrl: nextImages[0] || '' } : v,
      ),
    }));
  };

  const handleUploadColorPhotos = async (color: string, files: File[]) => {
    if (!files || files.length === 0) return;
    setColorUploading(color);
    try {
      const uploadedUrls = await uploadImageFilesToCloud(files);
      if (uploadedUrls.length > 0) {
        const currentImgs = colorPhotos[color] || [];
        const nextImages = mergeUniqueVariantImages(currentImgs, uploadedUrls);
        updateColorPhotosList(color, nextImages);
        showToast(
          `${uploadedUrls.length} photo${uploadedUrls.length > 1 ? 's' : ''} uploaded for ${color}!`,
          'success',
        );
      }
    } finally {
      setColorUploading(null);
    }
  };

  const handleToggleGalleryImageForColor = (color: string, imageUrl: string, addOnly = false) => {
    const cleanUrl = imageUrl.trim();
    if (!cleanUrl) return;
    const currentImgs = colorPhotos[color] || [];
    const exists = currentImgs.includes(cleanUrl);
    if (exists && addOnly) {
      showToast(`Photo already linked to ${color}`, 'success');
      return;
    }
    const nextImages = exists
      ? removeVariantImageAt(currentImgs, cleanUrl)
      : mergeUniqueVariantImages(currentImgs, [cleanUrl]);
    updateColorPhotosList(color, nextImages);
    showToast(
      exists ? `Removed photo from ${color} variants` : `Added photo to ${color} variants!`,
      'success',
    );
  };

  const handleSetPrimaryColorPhoto = (color: string, imageUrl: string) => {
    const currentImgs = colorPhotos[color] || [];
    const nextImages = reorderPrimaryVariantImage(currentImgs, imageUrl);
    updateColorPhotosList(color, nextImages);
    showToast(`Set main photo for ${color}!`, 'success');
  };

  const handleRemoveColorPhoto = (color: string, imageUrl: string) => {
    const currentImgs = colorPhotos[color] || [];
    const nextImages = removeVariantImageAt(currentImgs, imageUrl);
    updateColorPhotosList(color, nextImages);
    showToast(`Removed photo from ${color}`);
  };

  const handleToggleColor = (color: string) => {
    const updated = selectedColors.includes(color)
      ? selectedColors.filter((c) => c !== color)
      : [...selectedColors, color];
    setSelectedColors(updated);
    rebuildVariants(variantMode, updated, selectedSizes, formData.price, formData.stock);
  };

  const handleToggleSize = (size: string) => {
    const updated = selectedSizes.includes(size)
      ? selectedSizes.filter((s) => s !== size)
      : [...selectedSizes, size];
    setSelectedSizes(updated);
    rebuildVariants(variantMode, selectedColors, updated, formData.price, formData.stock);
  };

  const handleAddCustomColor = () => {
    if (!customColorInput.trim()) return;
    const clean = customColorInput.trim();
    if (!selectedColors.includes(clean)) {
      const updated = [...selectedColors, clean];
      setSelectedColors(updated);
      rebuildVariants(variantMode, updated, selectedSizes, formData.price, formData.stock);
    }
    setCustomColorInput('');
  };

  const handleAddCustomSize = () => {
    if (!customSizeInput.trim()) return;
    const clean = customSizeInput.trim();
    if (!selectedSizes.includes(clean)) {
      const updated = [...selectedSizes, clean];
      setSelectedSizes(updated);
      rebuildVariants(variantMode, selectedColors, updated, formData.price, formData.stock);
    }
    setCustomSizeInput('');
  };

  const handleSelectSingleSize = (size: string) => {
    setSingleSize((prev) => (prev === size ? '' : size));
  };

  const handleAddSingleCustomSize = () => {
    const clean = singleCustomSizeInput.trim();
    if (!clean) return;
    setSingleSize(clean);
    setSingleCustomSizeInput('');
  };

  const handleSelectSingleColor = (color: string) => {
    setSingleColor((prev) => {
      const next = prev === color ? '' : color;
      setFormData((fd) => ({ ...fd, color: next }));
      return next;
    });
  };

  const handleAddSingleCustomColor = () => {
    const clean = singleCustomColorInput.trim();
    if (!clean) return;
    setSingleColor(clean);
    setFormData((fd) => ({ ...fd, color: clean }));
    setSingleCustomColorInput('');
  };

  const handleVariantModeChange = (mode: VariantMode) => {
    if (mode === 'NONE') {
      if (!singleSize && selectedSizes.length > 0) {
        setSingleSize(selectedSizes[0]);
      }
      if (!singleColor && selectedColors.length > 0) {
        setSingleColor(selectedColors[0]);
      }
      setVariantMode('NONE');
      rebuildVariants('NONE', selectedColors, selectedSizes, formData.price, formData.stock);
      return;
    }

    const nextColors =
      selectedColors.length === 0 && singleColor.trim() ? [singleColor.trim()] : selectedColors;
    const nextSizes =
      selectedSizes.length === 0 && singleSize.trim() ? [singleSize.trim()] : selectedSizes;
    if (nextColors !== selectedColors) setSelectedColors(nextColors);
    if (nextSizes !== selectedSizes) setSelectedSizes(nextSizes);

    setVariantMode(mode);
    rebuildVariants(mode, nextColors, nextSizes, formData.price, formData.stock);
  };

  const handleRemoveVariantRow = (index: number) => {
    const updated = formData.variants.filter((_: any, i: number) => i !== index);
    const totalStock = updated.reduce((sum: number, v: any) => sum + Number(v.stock || 0), 0);
    setFormData((prev) => ({
      ...prev,
      variants: updated,
      stock: totalStock,
    }));
  };

  const handleDynamicAttributeChange = (id: string, value: any) => {
    setFormData((prev) => ({
      ...prev,
      [id]: value,
      attributes: {
        ...prev.attributes,
        [id]: value,
      },
    }));
  };

  const handleSubmit = async (
    e: React.FormEvent,
    explicitStatus?: 'draft' | 'pending_approval' | 'active',
  ) => {
    e.preventDefault();
    if (adminShopMode && !resolvedTargetShopId) {
      showToast(
        'Please select a Target Seller Shop first so this product goes to the right store.',
        'error',
      );
      return;
    }
    const effectiveCategoryId = selectedCategoryIds[0] || formData.categoryId;
    if (!formData.name || !effectiveCategoryId) {
      showToast('Please fill in mandatory fields: Product Name & Category.', 'error');
      return;
    }

    const variantFallbackUrls = Array.from(
      new Set<string>((formData.variants || []).flatMap((v: any) => normalizeVariantImages(v))),
    ).filter((u) => !u.startsWith('data:') && !u.startsWith('blob:'));

    if (formData.images.length === 0 && variantFallbackUrls.length === 0) {
      showToast('Please upload at least 1 product image.', 'error');
      return;
    }

    // Pricing validation (Section 4, 5, 6, 8)
    const sellingPrice = Number(formData.price);
    const mrp = Number(formData.compareAtPrice);
    if (mrp > 0) {
      if (sellingPrice > mrp) {
        showToast(`Selling price (₹${sellingPrice}) cannot exceed MRP (₹${mrp}).`, 'error');
        return;
      }
      const floors = CommissionService.calculatePricingFloors(mrp);
      if (CommissionService.roundMoney(sellingPrice) < floors.psychologicalMinimumSellingPrice) {
        showToast(
          `Selling price (₹${sellingPrice}) exceeds maximum allowed discount (70% limit with ₹1 psychological floor is ₹${floors.psychologicalMinimumSellingPrice}).`,
          'error',
        );
        return;
      }
    }

    const targetStatus = explicitStatus || formData.status;
    if (variantMode === 'NONE' && targetStatus !== 'draft' && !singleSize.trim()) {
      showToast(
        'Please select the available 1 size for this product in Section 6 (e.g. UK 8, 32, M, or Free Size).',
        'error',
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const endpoint = productId
        ? `/api/v1/seller/products/${productId}`
        : '/api/v1/seller/products';
      const method = productId ? 'PUT' : 'POST';

      // 1. Normalize images: support { imageUrl }, { url }, { secureUrl }, string URLs
      const rawProductImages =
        formData.images && formData.images.length > 0
          ? formData.images
          : variantFallbackUrls.map((url, idx) => ({
              imageUrl: url,
              isPrimary: idx === 0,
              sortOrder: idx,
            }));

      const normalizedImages = rawProductImages
        .map((img: any, idx: number) => {
          const resolvedUrl =
            typeof img === 'string' ? img : (img.imageUrl || img.secureUrl || img.url || '').trim();
          return {
            ...img,
            imageUrl: resolvedUrl,
            altText: img.altText || formData.name || 'Product Image',
            isPrimary: Boolean(img.isPrimary),
            sortOrder: img.sortOrder ?? idx,
          };
        })
        .filter((img: any) => Boolean(img.imageUrl));

      if (normalizedImages.length === 0) {
        showToast('Please upload at least 1 product image.', 'error');
        setIsSubmitting(false);
        return;
      }

      // 2. Ensure exactly one primary image is designated and moved to index 0
      const primaryIdx = normalizedImages.findIndex((img: any) => img.isPrimary);
      if (primaryIdx > 0) {
        const [prim] = normalizedImages.splice(primaryIdx, 1);
        normalizedImages.unshift(prim);
      } else if (normalizedImages.length > 0 && primaryIdx === -1) {
        normalizedImages[0].isPrimary = true;
      }

      // 3. If any image in the gallery is still a raw data/blob URI, upload it to Cloudinary before submission
      for (let i = 0; i < normalizedImages.length; i++) {
        const img = normalizedImages[i];
        if (img.imageUrl.startsWith('data:') || img.imageUrl.startsWith('blob:')) {
          try {
            const uploadRes = await fetch('/api/v1/upload?folder=seller_products', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ images: [img.imageUrl] }),
            });
            const uploadData = await uploadRes.json();
            if (
              uploadData.success &&
              uploadData.data?.[0]?.secureUrl &&
              !uploadData.data[0].secureUrl.startsWith('data:')
            ) {
              img.imageUrl = uploadData.data[0].secureUrl;
            } else {
              throw new Error(
                uploadData.message ||
                  `Failed to upload photo #${i + 1} to cloud storage. Please remove and re-add this photo.`,
              );
            }
          } catch (uploadErr: any) {
            throw new Error(
              uploadErr.message ||
                `Failed to upload photo #${i + 1}. Please ensure photos are valid image files under 4MB.`,
            );
          }
        }
      }

      // Clean images payload for Zod validation (must be valid URL, not empty, not raw base64)
      const validImages = normalizedImages.filter(
        (img: any) => Boolean(img.imageUrl) && !img.imageUrl.startsWith('data:'),
      );

      const primValidIdx = validImages.findIndex((img: any) => img.isPrimary);
      if (primValidIdx > 0) {
        const [prim] = validImages.splice(primValidIdx, 1);
        validImages.unshift(prim);
      } else if (validImages.length > 0 && primValidIdx === -1) {
        validImages[0].isPrimary = true;
      }

      const sanitizedImages = validImages.map((img: any, idx: number) => ({
        imageUrl: img.imageUrl,
        altText: img.altText || formData.name || 'Product Image',
        isPrimary: idx === 0,
        sortOrder: idx,
      }));

      if (sanitizedImages.length === 0) {
        showToast(
          'At least one valid product image is required. Please upload photos before updating.',
          'error',
        );
        setIsSubmitting(false);
        return;
      }

      // Keep state in sync with resolved Cloudinary URLs
      setFormData((prev) => ({
        ...prev,
        images: sanitizedImages,
      }));

      // Normalize variants images (or synthesize single-size/color variant in NONE mode)
      const normalizedVariants =
        variantMode === 'NONE'
          ? buildSingleProductVariants({
              existingVariant: initialSingleVariantRef.current,
              singleSize,
              singleColor: singleColor.trim() || formData.color || '',
              price: Number(formData.price),
              compareAtPrice:
                formData.compareAtPrice && Number(formData.compareAtPrice) > 0
                  ? Number(formData.compareAtPrice)
                  : undefined,
              stock: Number(formData.stock),
              galleryImageUrls: sanitizedImages.map((img: any) => img.imageUrl),
            })
          : (formData.variants || []).map((v: any) => {
              const rawVariantImgs = normalizeVariantImages(v).map((url) => {
                if (url.startsWith('data:')) {
                  const matched = sanitizedImages.find(
                    (si: any) => si.imageUrl && !si.imageUrl.startsWith('data:'),
                  );
                  return matched ? matched.imageUrl : '';
                }
                return url;
              });
              const cleanVariantImgs = mergeUniqueVariantImages(rawVariantImgs, []);
              const vImgUrl = cleanVariantImgs[0] || '';
              return {
                ...v,
                price: Number(v.price) || Number(formData.price),
                compareAtPrice:
                  v.compareAtPrice && Number(v.compareAtPrice) > 0
                    ? Number(v.compareAtPrice)
                    : undefined,
                costPrice: v.costPrice && Number(v.costPrice) > 0 ? Number(v.costPrice) : undefined,
                stock: Number(v.stock) || 0,
                images: cleanVariantImgs,
                imageUrl: vImgUrl,
              };
            });

      const resolvedProductColor =
        variantMode === 'NONE'
          ? singleColor.trim() || formData.color || undefined
          : formData.color || undefined;

      const payload = {
        ...formData,
        taxGstRate: effectiveShopHasGst === false ? 0 : Number(formData.taxGstRate),
        ...(adminShopMode && resolvedTargetShopId ? { shopId: resolvedTargetShopId } : {}),
        color: resolvedProductColor,
        images: sanitizedImages,
        status: explicitStatus || formData.status,
        categoryId: effectiveCategoryId,
        categoryIds: selectedCategoryIds.length > 0 ? selectedCategoryIds : [effectiveCategoryId],
        price: Number(formData.price),
        compareAtPrice:
          formData.compareAtPrice && Number(formData.compareAtPrice) > 0
            ? Number(formData.compareAtPrice)
            : undefined,
        costPrice:
          formData.costPrice && Number(formData.costPrice) > 0
            ? Number(formData.costPrice)
            : undefined,
        stock: Number(formData.stock),
        variants: normalizedVariants,
      };

      const jsonString = JSON.stringify(payload);
      if (jsonString.length > 3.8 * 1024 * 1024) {
        throw new Error(
          'Listing payload size exceeds allowed limit (4MB). Please reduce images or description length.',
        );
      }

      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: jsonString,
      });

      const rawText = await res.text();
      let data: any;
      try {
        data = JSON.parse(rawText);
      } catch {
        if (
          res.status === 413 ||
          rawText.toLowerCase().includes('payload_too_large') ||
          rawText.toLowerCase().includes('entity too large')
        ) {
          throw new Error(
            'Listing update failed: Upload payload exceeded size limit (max 4MB). Please ensure photos are under 4MB.',
          );
        }
        throw new Error(
          rawText?.slice(0, 150) || `Server returned error (${res.status}): Please try again.`,
        );
      }

      if (data.success) {
        try {
          localStorage.removeItem(DRAFT_STORAGE_KEY);
        } catch (e) {}
        showToast(
          adminShopMode && resolvedTargetShop?.name
            ? `Product saved for ${resolvedTargetShop.name}!`
            : data.message || 'Product saved successfully!',
          'success',
        );
        setTimeout(() => {
          router.push(backHref);
        }, 1200);
      } else {
        const errorDetail =
          data.errors && typeof data.errors === 'object'
            ? Object.values(data.errors).flat().join(', ')
            : data.message;
        showToast(errorDetail || 'Server error: please try again after sometime', 'error');
      }
    } catch (err: any) {
      console.error('Error saving product:', err);
      showToast(err.message || 'Server error: please try again after sometime', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Group dynamic attributes by group
  const groupedAttributes = useMemo(() => {
    const groups: Record<string, any[]> = {
      'Styling & Fit': [],
      'Fabric & Material': [],
      'Details & Work': [],
      Specifications: [],
      'Care & Details': [],
    };

    activeTemplate.attributes.forEach((attr) => {
      const grp = attr.group || 'Styling & Fit';
      if (!groups[grp]) groups[grp] = [];
      groups[grp].push(attr);
    });

    return groups;
  }, [activeTemplate]);

  if (isLoadingProduct) {
    return (
      <div className="min-h-[500px] flex flex-col items-center justify-center p-8 bg-white rounded-3xl border border-slate-200 shadow-xs max-w-6xl mx-auto my-8">
        <div className="w-12 h-12 border-4 border-navy border-t-orange rounded-full animate-spin mb-4" />
        <h3 className="text-base font-bold text-slate-800">Loading Product Details...</h3>
        <p className="text-xs text-slate-500 mt-1">
          Retrieving product catalog information, variants matrix, and images...
        </p>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => handleSubmit(e, adminShopMode ? adminPublishStatus : 'pending_approval')}
      className="space-y-4 sm:space-y-5 max-w-6xl mx-auto pb-16"
    >
      {/* Header Bar */}
      <div className="flex items-center justify-between gap-3 bg-white p-3 sm:p-4 rounded-xl sm:rounded-2xl border border-slate-200 shadow-xs sticky top-2 sm:top-4 z-20 backdrop-blur-md">
        <div className="flex items-center gap-2.5 sm:gap-3">
          <Link
            href={backHref}
            className="p-1.5 sm:p-2 text-slate-500 hover:text-navy hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
            title="Back to Products Catalog"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div className="flex items-center gap-2 sm:gap-2.5">
            <h1 className="text-lg sm:text-xl font-extrabold text-navy tracking-tight">
              {productId
                ? t('form.pageTitleEdit', 'Edit Product')
                : adminShopMode
                  ? 'Add Product for Seller Shop'
                  : t('form.pageTitleNew', 'Add New Product')}
            </h1>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-orange/10 text-orange border border-orange/20">
              {productId ? 'Editing' : adminShopMode ? 'Admin Mode' : 'Draft'}
            </span>
          </div>
        </div>

        {/* Auto-save & Clear Draft Controls */}
        <div className="flex items-center gap-2 sm:gap-3">
          {draftStatus === 'saving' && (
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 bg-slate-50 px-2.5 py-1 rounded-full border border-slate-200">
              <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping" />
              <span>Saving draft...</span>
            </div>
          )}
          {draftStatus === 'saved' && lastSavedTime && (
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span className="hidden xs:inline">Auto-saved</span> {lastSavedTime}
            </div>
          )}
          {(lastSavedTime || hasRestoredDraft) && (
            <button
              type="button"
              onClick={handleClearDraft}
              title="Discard draft and reset form"
              className="text-[11px] font-bold text-slate-400 hover:text-rose-600 px-2 py-1 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" />
              <span className="hidden sm:inline">Reset Form</span>
            </button>
          )}
        </div>
      </div>

      {/* Admin Target Shop Lock Banner */}
      {adminShopMode && (
        <div
          className={`p-4 sm:p-5 rounded-2xl border-2 shadow-xs space-y-3 ${
            resolvedTargetShop ? 'bg-navy/[0.03] border-navy/25' : 'bg-amber-50 border-amber-300'
          }`}
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="space-y-1">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-orange">
                <ShieldCheck className="w-3.5 h-3.5" />
                {productId
                  ? 'Shop-Locked Edit Mode (Cross-Shop Move Blocked)'
                  : 'Admin On-Behalf Listing • Strict Shop Isolation'}
              </span>
              {resolvedTargetShop ? (
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm sm:text-base font-black text-navy">
                    Target Shop: {resolvedTargetShop.name}
                  </h2>
                  {(resolvedTargetShop.city || resolvedTargetShop.state) && (
                    <span className="text-xs font-semibold text-slate-600">
                      (
                      {[resolvedTargetShop.city, resolvedTargetShop.state]
                        .filter(Boolean)
                        .join(', ')}
                      )
                    </span>
                  )}
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                      resolvedTargetShop.hasGst
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    {resolvedTargetShop.hasGst ? 'Pan-India (GST)' : 'Same-State (Non-GST)'}
                  </span>
                </div>
              ) : (
                <p className="text-xs sm:text-sm font-bold text-amber-900">
                  Select a verified Target Seller Shop below before filling or publishing this
                  product.
                </p>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
              {!productId && (
                <select
                  value={targetShopId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setTargetShopId(nextId);
                    setFormData(getDefaultFormData());
                    setSelectedCategoryIds([]);
                    setSelectedColors([]);
                    setSelectedSizes([]);
                    setColorPhotos({});
                    setHasRestoredDraft(false);
                    setLastSavedTime(null);
                    setDraftStatus('idle');
                    setAiGeneratedSuccess(false);
                  }}
                  disabled={isLoadingAdminShops}
                  className="bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-navy focus:border-orange focus:outline-none min-w-[220px]"
                >
                  <option value="">
                    {isLoadingAdminShops
                      ? 'Loading approved shops...'
                      : '-- Choose Target Shop * --'}
                  </option>
                  {adminShops.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {s.city ? ` (${s.city})` : ''}
                    </option>
                  ))}
                </select>
              )}

              <select
                value={adminPublishStatus}
                onChange={(e) =>
                  setAdminPublishStatus(e.target.value === 'draft' ? 'draft' : 'active')
                }
                className="bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-navy focus:border-orange focus:outline-none"
                title="Listing status when saved"
              >
                <option value="active">Status: Publish Live (Active)</option>
                <option value="draft">Status: Save as Draft</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Restored Draft Notification Banner */}
      {hasRestoredDraft && (
        <div className="bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200 text-emerald-950 p-3 sm:p-3.5 rounded-2xl text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-xs">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <p className="font-bold text-emerald-900">
                Pichli Session ki Product Details Restore Ho Gayi Hain!
              </p>
              <p className="text-[11px] text-emerald-700">
                Browser band hone se pehle aapne jo information fill ki thi, sabhi safely restore
                kar di gayi hai (
                {lastSavedTime ? `Last saved at ${lastSavedTime}` : 'Draft recovered'}).
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
            <button
              type="button"
              onClick={() => setHasRestoredDraft(false)}
              className="px-3 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 rounded-xl transition-colors cursor-pointer"
            >
              Dismiss
            </button>
            <button
              type="button"
              onClick={handleClearDraft}
              className="px-3 py-1.5 text-[11px] font-bold text-rose-700 bg-white hover:bg-rose-50 border border-rose-200 rounded-xl transition-colors cursor-pointer flex items-center gap-1 shadow-2xs"
            >
              <Trash2 className="w-3.5 h-3.5" /> Clear & Start Fresh
            </button>
          </div>
        </div>
      )}

      {/* Toast Alert */}
      {toastMessage && (
        <div
          className={`p-4 rounded-xl text-sm font-medium border flex items-center justify-between transition-all ${
            toastMessage.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span>{toastMessage.text}</span>
          <button
            onClick={() => setToastMessage(null)}
            className="text-xs opacity-70 hover:opacity-100 font-bold"
          >
            ✕
          </button>
        </div>
      )}

      {/* SECTION 1: COMMON PRODUCT INFORMATION */}
      <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-4 sm:p-5 shadow-xs space-y-3.5 sm:space-y-4">
        <div className="flex items-start sm:items-center justify-between border-b border-slate-100 pb-2.5 gap-2">
          <div className="min-w-0 pr-1">
            <h2 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-navy flex items-center gap-1.5 sm:gap-2">
              <ShoppingBag className="w-4 h-4 text-orange shrink-0" /> Section 1: Common Product
              Information
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Basic product identity, brand name, and category placement.
            </p>
          </div>
          <span className="shrink-0 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full text-[10px] sm:text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
            Step 1 of 6
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4 text-xs">
          <div className="md:col-span-2">
            <div className="flex items-center justify-between mb-1">
              <label className="block font-bold text-slate-700 uppercase tracking-wider">
                {t('form.productTitle', 'Product Name / Title')}{' '}
                <span className="text-rose-500">*</span>
              </label>
              {isLiveCategorizing && (
                <span className="text-[10px] font-bold text-orange flex items-center gap-1 animate-pulse">
                  <Sparkles className="w-3 h-3" /> Analyzing garment...
                </span>
              )}
            </div>
            <input
              type="text"
              required
              placeholder={t(
                'form.productTitlePlaceholder',
                'e.g. Royal Blue Banarasi Silk Saree with Gold Zari Border',
              )}
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 sm:px-4 py-2.5 sm:py-3 text-slate-900 font-bold focus:border-navy focus:bg-white focus:outline-none transition-all shadow-2xs"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              💡{' '}
              {t(
                'form.productTitleHint',
                'Include brand, type, color, and key feature for best customer visibility.',
              )}
            </p>

            {/* LIVE AI SHORTLISTED CATEGORIES BAR */}
            {liveTopCandidates.length > 0 && (
              <div className="mt-2.5 p-3 rounded-xl bg-gradient-to-r from-orange-50/70 via-amber-50/40 to-white border border-orange/25 shadow-2xs space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 text-xs font-black text-navy">
                    <Sparkles className="w-3.5 h-3.5 text-orange animate-pulse" />
                    <span>AI Shortlisted Categories:</span>
                    <span className="text-[10px] font-semibold text-slate-500 hidden sm:inline">
                      (1-Click auto-sets category, size chart & attributes)
                    </span>
                  </div>
                  {extractedAttributes &&
                    (extractedAttributes.fabric || extractedAttributes.pattern) && (
                      <button
                        type="button"
                        onClick={handleApplyExtractedAttributes}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-orange/10 hover:bg-orange/20 text-orange font-extrabold text-[10px] transition-all cursor-pointer border border-orange/20 active:scale-95"
                        title="Auto-fill detected attributes from product name"
                      >
                        <Sparkles className="w-3 h-3" /> Auto-fill{' '}
                        {extractedAttributes.fabric || extractedAttributes.pattern}
                      </button>
                    )}
                </div>

                <div className="flex flex-wrap gap-1.5 sm:gap-2">
                  {liveTopCandidates.map((candidate, idx) => {
                    const isCurrentActive =
                      selectedCategoryIds[0] === candidate.categoryId ||
                      formData.categoryId === candidate.categoryId;
                    return (
                      <button
                        key={candidate.categoryId}
                        type="button"
                        onClick={() => handleApplyCandidate(candidate)}
                        className={`group inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border shadow-2xs active:scale-95 ${
                          isCurrentActive
                            ? 'bg-navy text-white border-navy ring-2 ring-navy/20 font-black'
                            : 'bg-white hover:bg-orange/5 text-slate-700 hover:text-navy border-slate-200 hover:border-orange/40'
                        }`}
                      >
                        {isCurrentActive ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <span className="w-4 h-4 rounded-full bg-slate-100 group-hover:bg-orange/10 text-slate-600 group-hover:text-orange text-[10px] font-black flex items-center justify-center">
                            {idx + 1}
                          </span>
                        )}
                        <span>{candidate.name}</span>
                        <span
                          className={`px-1.5 py-0.2 rounded-md text-[10px] font-extrabold ${
                            isCurrentActive
                              ? 'bg-white/20 text-emerald-300'
                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          }`}
                        >
                          {candidate.matchPercentage}% match
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
              Brand Name
            </label>
            <input
              type="text"
              placeholder="e.g. Jiivaa Couture, Boutique Edition, Self Manufactured"
              value={formData.brand}
              onChange={(e) => setFormData({ ...formData, brand: e.target.value })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 sm:px-4 py-2.5 sm:py-3 text-slate-900 font-medium focus:border-navy focus:bg-white focus:outline-none transition-all"
            />
          </div>

          {/* DYNAMIC CATEGORY & GARMENT TYPE SELECTOR */}
          <div className="md:col-span-2 bg-gradient-to-br from-orange-50/30 via-slate-50/60 to-white p-4 sm:p-5 rounded-2xl border border-orange/20 space-y-3.5 sm:space-y-4 shadow-2xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 border-b border-orange/15 pb-2.5 sm:pb-3">
              <div>
                <h3 className="text-xs sm:text-sm font-extrabold text-navy">
                  Dynamic Garment & Category Selection
                </h3>
                <p className="hidden sm:block text-[11px] text-slate-600 mt-0.5">
                  Choose the garment to automatically open its tailored attributes in Section 2 and
                  configure its size system.
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={handleAutoDetectCategories}
                  className="inline-flex items-center gap-1.5 px-3 py-1 bg-orange hover:bg-orange/90 text-white font-extrabold text-xs rounded-xl transition-all shadow-xs cursor-pointer active:scale-95"
                  title="Auto-detect garment and category from title"
                >
                  <Sparkles className="w-3.5 h-3.5" /> Auto-Detect
                </button>
                <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-white rounded-xl border border-slate-200 text-xs font-bold text-navy shadow-2xs">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>
                    Active Template: <strong className="text-orange">{activeTemplate.name}</strong>
                  </span>
                </div>
              </div>
            </div>

            {/* 1. Department Selection */}
            <div className="space-y-1.5">
              <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500">
                1. Select Department
              </label>
              <div className="flex flex-wrap gap-2">
                {CATEGORY_ENGINE_TAXONOMY.map((dept) => {
                  const isDeptActive = activeDeptId === dept.id;
                  const departmentLabel =
                    dept.name === 'Women'
                      ? "Women's Collection"
                      : dept.name === 'Men'
                        ? "Men's Collection"
                        : dept.name === 'Kids'
                          ? "Kids' Collection"
                          : dept.name === 'Footwear'
                            ? 'Footwear Collection'
                            : dept.name === 'Accessories'
                              ? 'Accessories Collection'
                              : `${dept.name} Collection`;
                  return (
                    <button
                      key={dept.id}
                      type="button"
                      onClick={() => {
                        setHasManualCategorySelection(true);
                        setActiveDeptId(dept.id);
                        if (dept.subCategories.length > 0) {
                          const firstSub = dept.subCategories[0];
                          setActiveSubId(firstSub.id);
                          if (firstSub.productTypes.length > 0) {
                            handleProductTypeChange(firstSub.productTypes[0].id, true);
                          }
                        }
                        if (dept.id === 'dept_men') {
                          setSelectedMainCat('group_men');
                        } else if (dept.id === 'dept_kids') {
                          setSelectedMainCat('group_kids');
                        } else if (dept.id === 'group_footwear') {
                          setSelectedMainCat('group_footwear');
                        } else if (dept.id === 'group_accessories') {
                          setSelectedMainCat('group_accessories');
                        } else {
                          setSelectedMainCat('group_women');
                        }
                      }}
                      className={`px-4 py-2 rounded-xl font-bold text-xs tracking-wide transition-all cursor-pointer ${
                        isDeptActive
                          ? 'bg-navy text-white shadow-xs ring-2 ring-navy/20'
                          : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                      }`}
                    >
                      <span>{departmentLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Subcategory / Section Selection */}
            <div className="space-y-1.5">
              <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500">
                2. Select Subcategory / Section
              </label>
              <div className="flex flex-wrap gap-1.5">
                {currentDepartmentDef?.subCategories.map((sub) => {
                  const isSubActive = activeSubId === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => {
                        setHasManualCategorySelection(true);
                        setActiveSubId(sub.id);
                        if (
                          sub.productTypes.length > 0 &&
                          !sub.productTypes.some((pt) => pt.id === formData.productType)
                        ) {
                          handleProductTypeChange(sub.productTypes[0].id, true);
                        }
                      }}
                      className={`px-3 py-1.5 rounded-xl font-bold text-xs transition-all cursor-pointer ${
                        isSubActive
                          ? 'bg-orange text-white shadow-xs font-black ring-2 ring-orange/20'
                          : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                      }`}
                    >
                      {sub.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Garment / Product Type Pills */}
            <div className="space-y-1.5">
              <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500">
                3. Select Garment Type & Attributes Template
              </label>
              <div className="flex flex-wrap gap-2">
                {currentSubCategoryDef?.productTypes.map((pt) => {
                  const isPtActive = (formData.productType || activeTemplate.id) === pt.id;
                  return (
                    <button
                      key={pt.id}
                      type="button"
                      onClick={() => {
                        setHasManualCategorySelection(true);
                        handleProductTypeChange(pt.id);
                      }}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                        isPtActive
                          ? 'bg-emerald-600 text-white shadow-xs ring-2 ring-emerald-600/20 font-black'
                          : 'bg-white text-slate-800 hover:bg-slate-100 border border-slate-300'
                      }`}
                    >
                      {isPtActive && <CheckCircle2 className="w-3.5 h-3.5 text-white" />}
                      <span>{pt.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Product Type / Specific Category (Quick Search Dropdown)
            </label>
            <select
              value={formData.productType || activeTemplate.id}
              onChange={(e) => {
                setHasManualCategorySelection(true);
                handleProductTypeChange(e.target.value);
              }}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 font-bold focus:border-navy focus:bg-white focus:outline-none transition-all cursor-pointer"
            >
              {CATEGORY_ENGINE_TAXONOMY.map((dept) => (
                <optgroup key={dept.id} label={`── ${dept.name.toUpperCase()} ──`}>
                  {dept.subCategories.map((sub) =>
                    sub.productTypes.map((pt) => (
                      <option key={pt.id} value={pt.id}>
                        {dept.name} ▸ {sub.name} ▸ {pt.name}
                      </option>
                    )),
                  )}
                </optgroup>
              ))}
            </select>
          </div>

          {/* Multi-Category Assignment Component */}
          <div className="md:col-span-2 space-y-3 bg-slate-50/70 p-4 rounded-2xl border border-slate-200">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
              <div>
                <label className="block font-extrabold text-slate-800 uppercase tracking-wider text-xs">
                  Category Mapping & Visibility <span className="text-rose-500">*</span>
                </label>
                <p className="text-[11px] text-slate-500">
                  Select all categories where this product should appear in store filters.
                </p>
              </div>

              <button
                type="button"
                onClick={handleAutoDetectCategories}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-orange hover:bg-orange/90 text-white font-extrabold text-[11px] rounded-xl transition-all shadow-xs cursor-pointer active:scale-95"
              >
                <Sparkles className="w-3.5 h-3.5" /> Auto-Detect Categories
              </button>
            </div>

            {/* 4-TIER SPOTLIGHT & STORE CURATIONS */}
            {liveSpotlightCurations.length > 0 && (
              <div className="p-3 bg-gradient-to-r from-amber-50/60 via-orange-50/30 to-white rounded-xl border border-amber-200/70 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-500 animate-pulse" />
                    <span className="text-xs font-black text-navy uppercase tracking-wider">
                      Auto-Curated Spotlight & Collections
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-500 font-medium">
                    Tagged automatically by style, price & discount rules
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {liveSpotlightCurations.map((spot) => {
                    const isSelected = selectedCategoryIds.includes(spot.id);
                    return (
                      <button
                        key={spot.id}
                        type="button"
                        onClick={() => toggleSpotlightTag(spot.id)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer border active:scale-95 ${
                          isSelected
                            ? 'bg-amber-500 text-white border-amber-600 shadow-2xs font-extrabold'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                        title={spot.reason}
                      >
                        {isSelected ? (
                          <CheckCircle2 className="w-3 h-3 text-white" />
                        ) : (
                          <Plus className="w-3 h-3 text-slate-400" />
                        )}
                        <span>{spot.name}</span>
                        {spot.badge && (
                          <span
                            className={`px-1 py-0.2 rounded text-[9px] font-black uppercase ${
                              isSelected ? 'bg-black/20 text-white' : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {spot.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Selected Category Tags Chips */}
            <div className="flex flex-wrap gap-1.5 min-h-[32px] p-2 bg-white rounded-xl border border-slate-200">
              {selectedCategoryIds.length === 0 ? (
                <span className="text-slate-400 text-[11px] italic">
                  No categories selected yet.
                </span>
              ) : (
                selectedCategoryIds.map((catId) => {
                  const item = allFlattenedCategories.find((c: any) => c.id === catId);
                  return (
                    <span
                      key={catId}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-navy/5 text-navy font-bold text-[11px] rounded-lg border border-navy/10 shadow-2xs"
                    >
                      {item ? `${item.mainGroupName} ▸ ${item.name}` : catId}
                      <button
                        type="button"
                        onClick={() => removeCategory(catId)}
                        className="text-slate-400 hover:text-rose-600 cursor-pointer ml-0.5"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  );
                })
              )}
            </div>

            {/* Category Search & Filter */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search categories & collections (e.g. Kurta, Saree, Denim, Cargo, Korean)..."
                value={categorySearchQuery}
                onChange={(e) => setCategorySearchQuery(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-navy font-medium"
              />
              {categorySearchQuery && (
                <button
                  type="button"
                  onClick={() => setCategorySearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer text-xs"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Category Browser Tabs (Shown when no search query active) */}
            {!categorySearchQuery.trim() && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {CATEGORY_TAXONOMY.map((mainCat) => (
                  <button
                    key={mainCat.id}
                    type="button"
                    onClick={() => handleMainCategoryChange(mainCat.id)}
                    className={`px-3 py-1.5 rounded-xl font-bold text-xs whitespace-nowrap transition-all cursor-pointer ${
                      selectedMainCat === mainCat.id
                        ? 'bg-navy text-white shadow-xs'
                        : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                    }`}
                  >
                    {mainCat.name}
                  </button>
                ))}
              </div>
            )}

            {/* Subcategory Checkbox Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 bg-white p-3 rounded-xl border border-slate-200 max-h-48 overflow-y-auto">
              {allFlattenedCategories
                .filter((c: any) => {
                  if (categorySearchQuery.trim()) {
                    const q = categorySearchQuery.toLowerCase();
                    return (
                      c.name.toLowerCase().includes(q) ||
                      c.breadcrumb.toLowerCase().includes(q) ||
                      c.id.toLowerCase().includes(q)
                    );
                  }
                  return c.mainGroupId === selectedMainCat;
                })
                .map((cat: any) => {
                  const isChecked = selectedCategoryIds.includes(cat.id);
                  return (
                    <label
                      key={cat.id}
                      className={`flex items-center gap-2 p-2 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                        isChecked
                          ? 'border-orange bg-orange/5 text-navy font-bold shadow-2xs'
                          : 'border-slate-100 hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleCategory(cat.id)}
                        className="rounded text-orange focus:ring-orange h-3.5 w-3.5 cursor-pointer"
                      />
                      <span className="truncate" title={cat.breadcrumb}>
                        {cat.name}
                      </span>
                    </label>
                  );
                })}
            </div>
          </div>

          <div className="md:col-span-2 space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label className="block font-bold text-slate-700 uppercase tracking-wider text-xs">
                Product Description <span className="text-rose-500">*</span>
              </label>

              {/* AI Assistance Toolbar */}
              <div className="flex items-center gap-1.5 flex-wrap">
                {/* Tone Selector */}
                <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[10px] font-bold">
                  <button
                    type="button"
                    onClick={() => setAiDescTone('royal')}
                    className={`px-2 py-0.5 rounded-md transition-all cursor-pointer ${
                      aiDescTone === 'royal'
                        ? 'bg-white text-navy shadow-xs'
                        : 'text-slate-500 hover:text-navy'
                    }`}
                    title="Luxury Royal Boutique Heritage Tone"
                  >
                    👑 Luxury
                  </button>
                  <button
                    type="button"
                    onClick={() => setAiDescTone('bullet')}
                    className={`px-2 py-0.5 rounded-md transition-all cursor-pointer ${
                      aiDescTone === 'bullet'
                        ? 'bg-white text-navy shadow-xs'
                        : 'text-slate-500 hover:text-navy'
                    }`}
                    title="Modern Clear Bullet Points"
                  >
                    ⚡ Bullets
                  </button>
                  <button
                    type="button"
                    onClick={() => setAiDescTone('seo')}
                    className={`px-2 py-0.5 rounded-md transition-all cursor-pointer ${
                      aiDescTone === 'seo'
                        ? 'bg-white text-navy shadow-xs'
                        : 'text-slate-500 hover:text-navy'
                    }`}
                    title="Marketplace & Search Engine Optimized"
                  >
                    🔍 SEO
                  </button>
                </div>

                {/* AI Generate Button */}
                <button
                  type="button"
                  disabled={isGeneratingAiDesc}
                  onClick={handleGenerateAiDescription}
                  className="inline-flex items-center gap-1.5 px-3 py-1 bg-gradient-to-r from-orange to-amber-600 hover:from-orange/95 hover:to-amber-500 text-white font-extrabold text-xs rounded-lg transition-all shadow-xs cursor-pointer active:scale-95 disabled:opacity-60"
                  title="Automatically generate description with AI based on title and attributes"
                >
                  <Sparkles className={`w-3.5 h-3.5 ${isGeneratingAiDesc ? 'animate-spin' : ''}`} />
                  <span>
                    {isGeneratingAiDesc
                      ? 'AI Writing...'
                      : formData.description.trim()
                        ? 'Enhance with AI'
                        : 'Generate with AI'}
                  </span>
                </button>

                {/* Undo Button */}
                {previousDesc && (
                  <button
                    type="button"
                    onClick={() => {
                      setFormData((prev) => ({ ...prev, description: previousDesc }));
                      setPreviousDesc(null);
                      showToast('Reverted to previous description.', 'success');
                    }}
                    className="text-[10px] font-bold text-slate-500 hover:text-navy px-1.5 py-1 rounded hover:bg-slate-100 transition-colors cursor-pointer"
                    title="Undo AI generation"
                  >
                    Undo
                  </button>
                )}
              </div>
            </div>

            <textarea
              required
              rows={6}
              placeholder="Describe the fabric, craftsmanship, wash care instructions, stitching details and styling tips... Or click 'Generate with AI' above to write it automatically!"
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl p-4 text-slate-900 font-medium focus:border-navy focus:bg-white focus:outline-none transition-all leading-relaxed text-xs"
            />

            {aiGeneratedSuccess && (
              <div className="flex items-center justify-between text-[11px] text-emerald-700 bg-emerald-50/70 border border-emerald-200/80 px-3 py-1.5 rounded-xl">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  Description written with AI. You can edit any line above or click Generate with AI
                  again for another variation.
                </span>
                <button
                  type="button"
                  onClick={() => setAiGeneratedSuccess(false)}
                  className="text-emerald-800 hover:text-emerald-950 font-bold ml-2 cursor-pointer"
                >
                  ✕
                </button>
              </div>
            )}
          </div>

          <div>
            <label className="font-bold text-slate-700 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
              <Video className="w-3.5 h-3.5 text-rose-500" /> Product Video URL (Optional)
            </label>
            <input
              type="url"
              placeholder="e.g. https://youtu.be/xxx or Cloudinary video link"
              value={formData.videoUrl}
              onChange={(e) => setFormData({ ...formData, videoUrl: e.target.value })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 font-medium focus:border-navy focus:bg-white focus:outline-none transition-all"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Search Tags / Keywords (Comma Separated)
            </label>
            <input
              type="text"
              placeholder="e.g. banarasi saree, silk saree, wedding wear, zari work"
              value={formData.metaKeywords}
              onChange={(e) => setFormData({ ...formData, metaKeywords: e.target.value })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 font-medium focus:border-navy focus:bg-white focus:outline-none transition-all"
            />
          </div>
        </div>

        {/* Product Images Drag & Drop Gallery */}
        <div className="space-y-3 pt-4 border-t border-slate-100">
          <div className="flex items-center justify-between">
            <label className="block font-bold text-slate-700 uppercase tracking-wider text-xs">
              Product Images Gallery <span className="text-rose-500">*</span>
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleOpenAiStudioModal()}
                className="inline-flex items-center gap-1.5 px-3 py-1 bg-gradient-to-r from-orange to-amber-500 hover:from-orange/90 hover:to-amber-500/90 text-white font-extrabold text-xs rounded-xl shadow-xs transition-all active:scale-95 cursor-pointer"
                title="Convert phone photos into studio catalog photos with Bria AI"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>AI Studio Magic</span>
              </button>
              <span className="text-[11px] text-slate-500 font-medium hidden sm:inline">
                {formData.images.length} photos uploaded (Click star to set main display photo)
              </span>
            </div>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (e.dataTransfer.files?.length)
                handleUploadMultipleImages(Array.from(e.dataTransfer.files));
            }}
            className={`border-2 border-dashed rounded-2xl p-6 text-center transition-all ${
              isDragging
                ? 'border-navy bg-navy/5'
                : 'border-slate-300 bg-slate-50 hover:bg-slate-100/50'
            }`}
          >
            <Upload className="w-8 h-8 text-slate-400 mx-auto mb-2" />
            <p className="text-xs font-bold text-slate-700">
              Drag & drop high-resolution product photos here
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Supports JPG, PNG, WebP up to 10MB each
            </p>
            <label className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 bg-navy hover:bg-navy-hover text-white font-bold text-xs rounded-xl cursor-pointer shadow-xs transition-all">
              Browse Files
              <input
                type="file"
                multiple
                accept="image/*"
                onChange={(e) => {
                  if (e.target.files?.length)
                    handleUploadMultipleImages(Array.from(e.target.files));
                }}
                className="hidden"
              />
            </label>
          </div>

          {/* Uploading Queue Progress */}
          {uploadingQueue.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
              {uploadingQueue.map((q) => (
                <div
                  key={q.id}
                  className="relative aspect-3/4 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 flex items-center justify-center"
                >
                  <img
                    src={q.previewUrl}
                    alt="Uploading"
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover opacity-50"
                  />
                  <span className="absolute text-[10px] font-bold text-navy bg-white/90 px-2 py-0.5 rounded-full shadow-xs">
                    Uploading...
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Uploaded Gallery Grid */}
          {formData.images.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3 pt-2">
              {formData.images.map((img: any, idx: number) => (
                <div
                  key={idx}
                  className={`group relative aspect-3/4 rounded-2xl overflow-hidden border-2 transition-all bg-white shadow-xs ${
                    img.isPrimary
                      ? 'border-orange ring-2 ring-orange/20'
                      : 'border-slate-200 hover:border-slate-400'
                  }`}
                >
                  <img
                    src={img.imageUrl}
                    alt={`Product ${idx + 1}`}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover"
                  />
                  {img.isPrimary && (
                    <span className="absolute top-2 left-2 bg-orange text-white font-black text-[9px] uppercase px-2 py-0.5 rounded-full shadow-xs">
                      Main Photo
                    </span>
                  )}

                  {/* Linked color badges on thumbnail */}
                  {(() => {
                    const linkedColors = Array.from(
                      new Set(
                        formData.variants
                          .filter((v: any) => v.imageUrl === img.imageUrl && v.color)
                          .map((v: any) => v.color),
                      ),
                    );
                    if (linkedColors.length === 0) return null;
                    return (
                      <div className="absolute bottom-1.5 left-1.5 right-1.5 flex flex-wrap gap-1 pointer-events-none">
                        {linkedColors.map((c: any) => (
                          <span
                            key={c}
                            className="bg-navy/90 text-orange font-bold text-[8px] px-1.5 py-0.5 rounded shadow-xs"
                          >
                            ✓ {c}
                          </span>
                        ))}
                      </div>
                    );
                  })()}

                  <div className="absolute inset-0 bg-navy/70 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1.5 p-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleOpenAiStudioModal(img.imageUrl)}
                        className="p-1.5 bg-orange hover:bg-orange/90 text-white rounded-lg text-xs font-bold shadow-xs cursor-pointer"
                        title="Make Studio Photo with AI"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                      </button>
                      {!img.isPrimary && (
                        <button
                          type="button"
                          onClick={() => handleSetPrimaryImage(idx)}
                          className="p-1.5 bg-white text-navy hover:text-orange rounded-lg text-xs font-bold shadow-xs cursor-pointer"
                          title="Set as Main Photo"
                        >
                          ★
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRemoveImage(idx)}
                        className="p-1.5 bg-rose-600 text-white rounded-lg text-xs shadow-xs hover:bg-rose-700 cursor-pointer"
                        title="Remove Photo"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {selectedColors.length > 0 && (
                      <select
                        defaultValue=""
                        onChange={(e) => {
                          const clr = e.target.value;
                          if (clr) {
                            handleToggleGalleryImageForColor(clr, img.imageUrl, true);
                          }
                          e.target.value = '';
                        }}
                        className="w-full text-center px-1 py-0.5 bg-white text-navy font-bold text-[9px] rounded shadow-xs outline-none cursor-pointer"
                        title="Add photo to a color variant"
                      >
                        <option value="" disabled>
                          + To Color ▾
                        </option>
                        {selectedColors.map((clr) => (
                          <option key={clr} value={clr}>
                            {clr}
                          </option>
                        ))}
                      </select>
                    )}

                    {formData.variants.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setFormData((prev) => ({
                            ...prev,
                            variants: prev.variants.map((v: any) => {
                              const nextImgs = mergeUniqueVariantImages(normalizeVariantImages(v), [
                                img.imageUrl,
                              ]);
                              return {
                                ...v,
                                images: nextImgs,
                                imageUrl: nextImgs[0] || img.imageUrl,
                              };
                            }),
                          }));
                          showToast('Added this photo to all variants!', 'success');
                        }}
                        className="w-full text-center px-1.5 py-0.5 bg-orange hover:bg-orange/90 text-white font-black text-[8px] uppercase tracking-wider rounded shadow-xs cursor-pointer"
                        title="Add to all variants"
                      >
                        All Variants
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* SECTION 2: DYNAMIC CATEGORY ATTRIBUTES ENGINE */}
      <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-4 sm:p-5 shadow-xs space-y-3.5 sm:space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 gap-2">
          <div className="min-w-0 flex items-center gap-1.5 sm:gap-2">
            <Layers className="w-4 h-4 text-orange shrink-0" />
            <h2 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-navy whitespace-nowrap truncate">
              Section 2: Dynamic Category Attributes
            </h2>
          </div>
          <span className="shrink-0 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full text-[10px] sm:text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
            Step 2 of 6
          </span>
        </div>

        <div className="space-y-4 text-xs">
          {Object.entries(groupedAttributes).map(([groupTitle, attributes]) => {
            if (attributes.length === 0) return null;
            return (
              <div
                key={groupTitle}
                className="space-y-2.5 bg-slate-50/50 p-3 sm:p-4 rounded-xl sm:rounded-2xl border border-slate-200"
              >
                <h3 className="font-extrabold uppercase tracking-wider text-[11px] text-navy">
                  {groupTitle}
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
                  {attributes.map((attr) => {
                    const currentValue =
                      (formData as any)[attr.id] || formData.attributes?.[attr.id] || '';

                    return (
                      <div key={attr.id} className="space-y-1 min-w-0">
                        <label
                          className="block font-bold text-slate-700 uppercase tracking-wider text-[10px] truncate"
                          title={attr.label}
                        >
                          {attr.label} {attr.required && <span className="text-rose-500">*</span>}
                        </label>

                        {attr.type === 'select' && attr.options ? (
                          <select
                            value={currentValue}
                            onChange={(e) => handleDynamicAttributeChange(attr.id, e.target.value)}
                            className="w-full bg-white border border-slate-200 rounded-lg sm:rounded-xl px-2.5 py-1.5 sm:px-3 sm:py-2 text-xs text-slate-900 font-medium focus:border-navy focus:outline-none transition-all cursor-pointer truncate"
                          >
                            <option value="">Select {attr.label}...</option>
                            {attr.options.map((opt: string) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            placeholder={attr.placeholder || `Enter ${attr.label}...`}
                            value={currentValue}
                            onChange={(e) => handleDynamicAttributeChange(attr.id, e.target.value)}
                            className="w-full bg-white border border-slate-200 rounded-lg sm:rounded-xl px-2.5 py-1.5 sm:px-3 sm:py-2 text-xs text-slate-900 font-medium focus:border-navy focus:outline-none transition-all"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* SECTION 3: PRICING, TAXATION & INVENTORY */}
      <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-4 sm:p-5 shadow-xs space-y-3.5 sm:space-y-4">
        <div className="flex items-start sm:items-center justify-between border-b border-slate-100 pb-2.5 gap-2">
          <div className="min-w-0 pr-1">
            <h2 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-navy flex items-center gap-1.5 sm:gap-2">
              <Percent className="w-4 h-4 text-orange shrink-0" /> Section 3: Pricing, GST Taxation
              & Inventory
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Customer selling price, MRP, GST tax rate, and warehouse stock tracking.
            </p>
          </div>
          <span className="shrink-0 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full text-[10px] sm:text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
            Step 3 of 6
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-xs">
          <div className="bg-orange-50/30 p-3.5 rounded-2xl border border-orange/20 space-y-1">
            <label className="block font-bold text-navy uppercase tracking-wider text-[10px]">
              {t('form.sellingPrice', 'Selling Price (₹)')}{' '}
              {effectiveShopHasGst !== false && (
                <span className="text-emerald-700 font-extrabold">(With GST)</span>
              )}{' '}
              <span className="text-rose-500">*</span>
            </label>
            <input
              type="number"
              required
              min={1}
              placeholder="e.g. 1499"
              value={formData.price || ''}
              onChange={(e) => setFormData({ ...formData, price: Number(e.target.value) })}
              className="w-full bg-white border border-slate-200 focus:border-orange rounded-xl px-3 py-2 text-navy font-mono font-extrabold text-base focus:outline-none transition-all"
            />
            <p className="text-[10px] text-slate-500">
              {effectiveShopHasGst === false
                ? t('form.sellingPriceHint', 'Final price customer pays (0% GST)')
                : t('form.sellingPriceHint', 'Final price customer pays (GST included)')}
            </p>
          </div>

          <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200 space-y-1">
            <label className="block font-bold text-slate-700 uppercase tracking-wider text-[10px]">
              {t('form.comparePrice', 'Maximum Retail Price (MRP)')}
            </label>
            <input
              type="number"
              placeholder="e.g. 2999"
              value={formData.compareAtPrice || ''}
              onChange={(e) => setFormData({ ...formData, compareAtPrice: Number(e.target.value) })}
              className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-700 font-mono font-bold text-base focus:outline-none"
            />
            {discountDetails ? (
              <p className="text-[10px] font-black text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full inline-block">
                Discount: {discountDetails.formattedPercent} OFF
              </p>
            ) : (
              <p className="text-[10px] text-slate-400">
                {t('form.comparePriceHint', 'Printed tag MRP')}
              </p>
            )}
          </div>

          {/* Pricing Floor & Psychological Pricing Action Callout */}
          {pricingFloors && formData.price === pricingFloors.normalMinimumSellingPrice && (
            <div className="col-span-full bg-gradient-to-r from-purple-50 to-indigo-50 border border-purple-200 p-3 rounded-xl flex flex-wrap items-center justify-between gap-2 shadow-xs">
              <div className="text-purple-900">
                <span className="font-bold text-xs">
                  70% Discount Price: ₹{pricingFloors.normalMinimumSellingPrice}
                </span>
                <p className="text-[11px] text-purple-700">
                  Optional psychological pricing: reduce selling price by ₹1 more.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setFormData({
                    ...formData,
                    price: pricingFloors.psychologicalMinimumSellingPrice,
                  })
                }
                className="bg-purple-600 hover:bg-purple-700 text-white font-bold px-3 py-1.5 rounded-lg text-xs shadow-sm flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <span>Use ₹1 Extra Discount</span>
                <span className="bg-purple-800 px-1.5 py-0.5 rounded font-mono text-[11px]">
                  ₹{pricingFloors.normalMinimumSellingPrice} → ₹
                  {pricingFloors.psychologicalMinimumSellingPrice}
                </span>
              </button>
            </div>
          )}

          {pricingFloors && formData.price === pricingFloors.psychologicalMinimumSellingPrice && (
            <div className="col-span-full bg-emerald-50 border border-emerald-200 p-3 rounded-xl flex flex-wrap items-center justify-between gap-2 shadow-xs">
              <div className="text-emerald-900">
                <span className="font-bold text-xs">
                  ✓ Psychological Pricing Active (₹{pricingFloors.psychologicalMinimumSellingPrice})
                </span>
                <p className="text-[11px] text-emerald-700">
                  70% discount floor with ₹1 psychological allowance applied.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setFormData({ ...formData, price: pricingFloors.normalMinimumSellingPrice })
                }
                className="text-emerald-800 hover:text-emerald-950 underline text-xs font-semibold cursor-pointer"
              >
                Reset to 70% (₹{pricingFloors.normalMinimumSellingPrice})
              </button>
            </div>
          )}

          {pricingFloors &&
            Number(formData.price) > 0 &&
            Number(formData.price) < pricingFloors.psychologicalMinimumSellingPrice && (
              <div className="col-span-full bg-rose-50 border border-rose-300 p-3 rounded-xl text-rose-800 text-xs font-semibold flex items-center gap-2">
                <span className="text-rose-600 font-black">⚠️ Discount Exceeds 70% Limit:</span>
                <span>
                  Minimum allowed selling price is ₹{pricingFloors.psychologicalMinimumSellingPrice}{' '}
                  (70% limit of ₹{pricingFloors.normalMinimumSellingPrice} with ₹1 psychological
                  floor).
                </span>
              </div>
            )}

          {Number(formData.compareAtPrice) > 0 &&
            Number(formData.price) > Number(formData.compareAtPrice) && (
              <div className="col-span-full bg-rose-50 border border-rose-300 p-3 rounded-xl text-rose-800 text-xs font-semibold flex items-center gap-2">
                <span className="text-rose-600 font-black">⚠️ Pricing Error:</span>
                <span>
                  Selling price (₹{formData.price}) cannot exceed MRP (₹{formData.compareAtPrice}).
                </span>
              </div>
            )}

          <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200 space-y-1">
            <label className="block font-bold text-slate-700 uppercase tracking-wider text-[10px]">
              Cost Price (Private - Not visible to buyers)
            </label>
            <input
              type="number"
              placeholder="e.g. 750"
              value={formData.costPrice || ''}
              onChange={(e) => setFormData({ ...formData, costPrice: Number(e.target.value) })}
              className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-600 font-mono font-medium text-sm focus:outline-none"
            />
            <p className="text-[10px] text-slate-400">Used for your profit calculations</p>
          </div>

          <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200 space-y-1.5">
            <label className="block font-bold text-slate-700 uppercase tracking-wider text-[10px]">
              GST Rate & HSN Code
            </label>
            {effectiveShopHasGst === false ? (
              <div className="space-y-1.5">
                <div className="grid grid-cols-2 gap-2">
                  <div className="w-full bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-2 text-amber-900 font-bold text-xs flex items-center">
                    0% GST (Non-GST)
                  </div>
                  <input
                    type="text"
                    maxLength={8}
                    placeholder="HSN (Optional)"
                    value={formData.hsnCode}
                    onChange={(e) =>
                      setFormData({ ...formData, hsnCode: e.target.value.replace(/\D/g, '') })
                    }
                    className="w-full bg-white border border-slate-200 rounded-xl px-2 py-2 text-slate-800 font-mono text-xs focus:outline-none"
                  />
                </div>
                <p className="text-[10px] text-amber-700 font-medium leading-tight">
                  Enrolment ID (Non-GST) seller: Buyer se GST nahi liya jayega (Bill of Supply,
                  same-state delivery).
                </p>
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={formData.taxGstRate}
                    onChange={(e) =>
                      setFormData({ ...formData, taxGstRate: Number(e.target.value) })
                    }
                    className="w-full bg-white border border-slate-200 rounded-xl px-2 py-2 text-slate-800 font-bold focus:outline-none"
                  >
                    {effectiveShopHasGst === null && <option value={0}>0% GST (Exempt)</option>}
                    <option value={3}>3% GST (Jewellery)</option>
                    <option value={5}>5% GST (Apparel &lt;₹1000)</option>
                    <option value={12}>12% GST (Apparel/Shoes ≥₹1000)</option>
                    <option value={18}>18% GST (Bags/Purse/Accessories)</option>
                    <option value={28}>28% GST</option>
                  </select>
                  <input
                    type="text"
                    maxLength={8}
                    placeholder="HSN (e.g. 4202 / 6204)"
                    value={formData.hsnCode}
                    onChange={(e) =>
                      setFormData({ ...formData, hsnCode: e.target.value.replace(/\D/g, '') })
                    }
                    className="w-full bg-white border border-slate-200 rounded-xl px-2 py-2 text-slate-800 font-mono text-xs focus:outline-none"
                  />
                </div>
                <p className="text-[10px] text-emerald-700 font-medium leading-tight">
                  Selling Price mein {formData.taxGstRate}% GST shamil hai
                  {formData.price > 0 && formData.taxGstRate > 0
                    ? ` (Taxable: ₹${((formData.price * 100) / (100 + formData.taxGstRate)).toFixed(2)} + GST: ₹${(formData.price - (formData.price * 100) / (100 + formData.taxGstRate)).toFixed(2)})`
                    : '.'}
                </p>
                {formData.price > 0 && formData.taxGstRate > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const withGst = Math.round(formData.price * (1 + formData.taxGstRate / 100));
                      setFormData((prev) => ({ ...prev, price: withGst }));
                      showToast(
                        `✓ Added ${formData.taxGstRate}% GST & rounded selling price to ₹${withGst}`,
                        'success',
                      );
                    }}
                    className="text-[10px] font-bold text-indigo-700 hover:text-indigo-900 underline cursor-pointer text-left block"
                  >
                    Without GST daala hai? +{formData.taxGstRate}% add karein (₹{formData.price} → ₹
                    {Math.round(formData.price * (1 + formData.taxGstRate / 100))})
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200 space-y-1 sm:col-span-2">
            <label className="block font-bold text-slate-700 uppercase tracking-wider text-[10px]">
              {t('form.stock', 'Total Stock Quantity')}
            </label>
            <input
              type="number"
              min={0}
              value={formData.stock}
              onChange={(e) => setFormData({ ...formData, stock: Number(e.target.value) })}
              className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-navy font-mono font-bold focus:outline-none"
            />
            <p className="text-[10px] text-slate-500">
              {formData.variants.length > 0
                ? `Auto-calculated from sum of variant stocks (${formData.stock} units)`
                : t('form.stockHint', 'Direct stock count for standalone item')}
            </p>
          </div>

          <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200 space-y-1 sm:col-span-2">
            <label className="block font-bold text-slate-700 uppercase tracking-wider text-[10px]">
              Low Stock Alert Threshold
            </label>
            <input
              type="number"
              min={1}
              value={formData.lowStockThreshold}
              onChange={(e) =>
                setFormData({ ...formData, lowStockThreshold: Number(e.target.value) })
              }
              className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-800 font-mono font-bold focus:outline-none"
            />
            <p className="text-[10px] text-slate-500">
              Triggers &quot;Only {formData.lowStockThreshold} left in stock!&quot; badge for
              buyers.
            </p>
          </div>
        </div>
      </div>

      {/* SECTION 4: SHIPPING & PACKAGE SPECIFICATIONS */}
      <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-4 sm:p-5 shadow-xs space-y-3.5 sm:space-y-4">
        <div className="flex items-start sm:items-center justify-between border-b border-slate-100 pb-2.5 gap-2">
          <div className="min-w-0 pr-1">
            <h2 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-navy flex items-center gap-1.5 sm:gap-2">
              <Truck className="w-4 h-4 text-orange shrink-0" />{' '}
              {t('form.sectionShippingTitle', 'Section 4: Shipping & Packaging Specifications')}
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {t(
                'form.sectionShippingSubtitle',
                'Physical package dead weight and dimensions used for courier rate estimation.',
              )}
            </p>
          </div>
          <span className="shrink-0 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full text-[10px] sm:text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
            Step 4 of 6
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-xs">
          <div>
            <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1 text-[10px]">
              {t('form.deadWeight', 'Dead Weight (Grams)')} <span className="text-rose-500">*</span>
            </label>
            <input
              type="number"
              placeholder="e.g. 450"
              value={formData.weight || ''}
              onChange={(e) => setFormData({ ...formData, weight: Number(e.target.value) })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-slate-900 font-mono font-bold focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1 text-[10px]">
              {t('form.packageLength', 'Package Length (cm)')}
            </label>
            <input
              type="number"
              placeholder="e.g. 30"
              value={formData.packageLength || ''}
              onChange={(e) => setFormData({ ...formData, packageLength: Number(e.target.value) })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-slate-900 font-mono focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1 text-[10px]">
              {t('form.packageWidth', 'Package Width (cm)')}
            </label>
            <input
              type="number"
              placeholder="e.g. 25"
              value={formData.packageWidth || ''}
              onChange={(e) => setFormData({ ...formData, packageWidth: Number(e.target.value) })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-slate-900 font-mono focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1 text-[10px]">
              {t('form.packageHeight', 'Package Height (cm)')}
            </label>
            <input
              type="number"
              placeholder="e.g. 5"
              value={formData.packageHeight || ''}
              onChange={(e) => setFormData({ ...formData, packageHeight: Number(e.target.value) })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-slate-900 font-mono focus:bg-white focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1 text-[10px]">
              {t('form.countryOfOrigin', 'Country of Origin')}
            </label>
            <input
              type="text"
              value={formData.countryOfOrigin}
              onChange={(e) => setFormData({ ...formData, countryOfOrigin: e.target.value })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-slate-900 font-medium focus:bg-white focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1 text-[10px]">
              {t('form.manufacturerDetails', 'Manufacturer / Packer Details')}
            </label>
            <input
              type="text"
              value={formData.manufacturerDetails}
              onChange={(e) => setFormData({ ...formData, manufacturerDetails: e.target.value })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-slate-900 font-medium focus:bg-white focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* SECTION 5: MANDATORY RETURN & REPLACEMENT POLICY */}
      <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-4 sm:p-5 shadow-xs space-y-3.5 sm:space-y-4">
        <div className="flex items-start sm:items-center justify-between border-b border-slate-100 pb-2.5 gap-2">
          <div className="min-w-0 pr-1">
            <h2 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-navy flex items-center gap-1.5 sm:gap-2">
              <RotateCcw className="w-4 h-4 text-orange shrink-0" />{' '}
              {t('form.sectionReturnTitle', 'Section 5: Return & Replacement Policy')}{' '}
              <span className="text-rose-500">*</span>
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {t(
                'form.sectionReturnSubtitle',
                'Select one of the 3 standardized customer return & replacement options enforced across the marketplace.',
              )}
            </p>
          </div>
          <span className="shrink-0 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full text-[10px] sm:text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
            Step 5 of 6
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* OPTION A: Return + Replacement */}
          <div
            onClick={() => setFormData({ ...formData, returnPolicyType: 'RETURN_AND_REPLACEMENT' })}
            className={`p-5 rounded-2xl border-2 cursor-pointer transition-all relative ${
              formData.returnPolicyType === 'RETURN_AND_REPLACEMENT'
                ? 'border-orange bg-orange/5 ring-2 ring-orange/20 shadow-xs'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center justify-between mb-3">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300">
                Option A • Full Flexibility
              </span>
              <div
                className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                  formData.returnPolicyType === 'RETURN_AND_REPLACEMENT'
                    ? 'border-orange bg-orange text-white'
                    : 'border-slate-300 bg-white'
                }`}
              >
                {formData.returnPolicyType === 'RETURN_AND_REPLACEMENT' && (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
              </div>
            </div>
            <h3 className="font-extrabold text-navy text-sm mb-1">
              {t('form.returnOptionA', 'Return + Replacement')}
            </h3>
            <p className="text-[11px] text-slate-600 leading-relaxed mb-4">
              {t(
                'form.returnOptionADesc',
                'Allows customers to request either a full return or a product replacement within the verified eligibility windows.',
              )}
            </p>
            <div className="bg-white/80 rounded-xl p-3 border border-slate-200 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500 text-[11px]">Return Window:</span>
                <span className="font-extrabold text-navy text-[11px]">Max 3 Days</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 text-[11px]">Replacement Window:</span>
                <span className="font-extrabold text-navy text-[11px]">Max 7 Days</span>
              </div>
            </div>
          </div>

          {/* OPTION B: Replacement Only */}
          <div
            onClick={() => setFormData({ ...formData, returnPolicyType: 'REPLACEMENT_ONLY' })}
            className={`p-5 rounded-2xl border-2 cursor-pointer transition-all relative ${
              formData.returnPolicyType === 'REPLACEMENT_ONLY'
                ? 'border-orange bg-orange/5 ring-2 ring-orange/20 shadow-xs'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center justify-between mb-3">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-navy/10 text-navy border border-navy/20">
                Option B • Size/Defect Exchange
              </span>
              <div
                className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                  formData.returnPolicyType === 'REPLACEMENT_ONLY'
                    ? 'border-orange bg-orange text-white'
                    : 'border-slate-300 bg-white'
                }`}
              >
                {formData.returnPolicyType === 'REPLACEMENT_ONLY' && (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
              </div>
            </div>
            <h3 className="font-extrabold text-navy text-sm mb-1">
              {t('form.returnOptionB', 'Replacement Only')}
            </h3>
            <p className="text-[11px] text-slate-600 leading-relaxed mb-4">
              {t(
                'form.returnOptionBDesc',
                'Returns for refund are not allowed. Customers may only request replacement for size or damaged items.',
              )}
            </p>
            <div className="bg-white/80 rounded-xl p-3 border border-slate-200 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500 text-[11px]">Return Window:</span>
                <span className="font-bold text-rose-600 text-[11px]">Not Allowed</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 text-[11px]">Replacement Window:</span>
                <span className="font-extrabold text-navy text-[11px]">Max 7 Days</span>
              </div>
            </div>
          </div>

          {/* OPTION C: None */}
          <div
            onClick={() => setFormData({ ...formData, returnPolicyType: 'NONE' })}
            className={`p-5 rounded-2xl border-2 cursor-pointer transition-all relative ${
              formData.returnPolicyType === 'NONE'
                ? 'border-orange bg-orange/5 ring-2 ring-orange/20 shadow-xs'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center justify-between mb-3">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-100 text-slate-800 border border-slate-300">
                Option C • Final Sale
              </span>
              <div
                className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                  formData.returnPolicyType === 'NONE'
                    ? 'border-orange bg-orange text-white'
                    : 'border-slate-300 bg-white'
                }`}
              >
                {formData.returnPolicyType === 'NONE' && <CheckCircle2 className="w-3.5 h-3.5" />}
              </div>
            </div>
            <h3 className="font-extrabold text-navy text-sm mb-1">
              {t('form.returnOptionC', 'None (Final Sale)')}
            </h3>
            <p className="text-[11px] text-slate-600 leading-relaxed mb-4">
              {t(
                'form.returnOptionCDesc',
                'Strictly no returns or replacements are accepted once the parcel has been delivered to the customer.',
              )}
            </p>
            <div className="bg-white/80 rounded-xl p-3 border border-slate-200 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500 text-[11px]">Return Window:</span>
                <span className="font-bold text-slate-500 text-[11px]">Not Allowed</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 text-[11px]">Replacement Window:</span>
                <span className="font-bold text-slate-500 text-[11px]">Not Allowed</span>
              </div>
            </div>
          </div>
        </div>

        <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center gap-2 text-[11px] text-slate-600">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>
            <strong>Enforced by JiivaaKart Marketplace:</strong> Sellers cannot input arbitrary
            return days. When an order is placed, this policy is permanently locked to that order.
          </span>
        </div>

        {/* Accepted Payment Modes: COD vs Prepaid */}
        <div className="pt-4 border-t border-slate-100 space-y-3">
          <div>
            <h3 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-navy flex items-center gap-1.5 sm:gap-2">
              <Wallet className="w-4 h-4 text-orange shrink-0" />{' '}
              {t('form.sectionPaymentTitle', 'Accepted Payment Options (COD / Prepaid)')}{' '}
              <span className="text-rose-500">*</span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Choose whether customers can pay via Cash on Delivery (COD), Online Prepaid, or both
              for this product.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* COD + Prepaid */}
            <div
              onClick={() => setFormData({ ...formData, paymentMode: 'BOTH' })}
              className={`p-4 rounded-2xl border-2 cursor-pointer transition-all relative ${
                formData.paymentMode === 'BOTH'
                  ? 'border-orange bg-orange/5 ring-2 ring-orange/20 shadow-xs'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300">
                  Recommended • Highest Conversion
                </span>
                <div
                  className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                    formData.paymentMode === 'BOTH'
                      ? 'border-orange bg-orange text-white'
                      : 'border-slate-300 bg-white'
                  }`}
                >
                  {formData.paymentMode === 'BOTH' && <CheckCircle2 className="w-3.5 h-3.5" />}
                </div>
              </div>
              <h4 className="font-extrabold text-navy text-sm mb-1 flex items-center gap-1.5">
                <Wallet className="w-4 h-4 text-orange shrink-0" />
                Both COD &amp; Prepaid
              </h4>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                Customers can choose either Cash on Delivery or Online Prepaid (UPI, Cards,
                NetBanking) at checkout.
              </p>
            </div>

            {/* Prepaid Only */}
            <div
              onClick={() => setFormData({ ...formData, paymentMode: 'PREPAID_ONLY' })}
              className={`p-4 rounded-2xl border-2 cursor-pointer transition-all relative ${
                formData.paymentMode === 'PREPAID_ONLY'
                  ? 'border-orange bg-orange/5 ring-2 ring-orange/20 shadow-xs'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-navy/10 text-navy border border-navy/20">
                  Zero RTO Risk
                </span>
                <div
                  className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                    formData.paymentMode === 'PREPAID_ONLY'
                      ? 'border-orange bg-orange text-white'
                      : 'border-slate-300 bg-white'
                  }`}
                >
                  {formData.paymentMode === 'PREPAID_ONLY' && (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                </div>
              </div>
              <h4 className="font-extrabold text-navy text-sm mb-1 flex items-center gap-1.5">
                <CreditCard className="w-4 h-4 text-navy shrink-0" />
                Prepaid Only (Online)
              </h4>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                COD is disabled for this item. Customers must pay online via UPI, Cards, or
                NetBanking.
              </p>
            </div>

            {/* COD Only */}
            <div
              onClick={() => setFormData({ ...formData, paymentMode: 'COD_ONLY' })}
              className={`p-4 rounded-2xl border-2 cursor-pointer transition-all relative ${
                formData.paymentMode === 'COD_ONLY'
                  ? 'border-orange bg-orange/5 ring-2 ring-orange/20 shadow-xs'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-800 border border-amber-300">
                  Cash on Delivery Only
                </span>
                <div
                  className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                    formData.paymentMode === 'COD_ONLY'
                      ? 'border-orange bg-orange text-white'
                      : 'border-slate-300 bg-white'
                  }`}
                >
                  {formData.paymentMode === 'COD_ONLY' && <CheckCircle2 className="w-3.5 h-3.5" />}
                </div>
              </div>
              <h4 className="font-extrabold text-navy text-sm mb-1 flex items-center gap-1.5">
                <Wallet className="w-4 h-4 text-amber-600 shrink-0" />
                COD Only
              </h4>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                Online Prepaid is disabled. Customers pay Cash on Delivery (marketplace ₹5,000 COD
                order limit applies).
              </p>
            </div>
          </div>

          {formData.paymentMode === 'COD_ONLY' && Number(formData.price || 0) > 5000 && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-[11px] font-semibold text-amber-900">
              Note: This product&apos;s selling price exceeds ₹5,000, while marketplace policy caps
              COD orders at ₹5,000. Consider selecting &quot;Both COD &amp; Prepaid&quot; or
              &quot;Prepaid Only&quot; so customers can still buy this item.
            </div>
          )}
        </div>
      </div>

      {/* SECTION 6: COLOR-FIRST PRODUCT VARIANT SYSTEM */}
      <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-4 sm:p-5 shadow-xs space-y-3.5 sm:space-y-4">
        <div className="flex items-start sm:items-center justify-between border-b border-slate-100 pb-2.5 gap-2">
          <div className="min-w-0 pr-1">
            <h2 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-navy flex items-center gap-1.5 sm:gap-2">
              <Boxes className="w-4 h-4 text-orange shrink-0" />{' '}
              {t('form.sectionVariantsTitle', 'Section 6: Product Variant Matrix & Photo Gallery')}
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {t(
                'form.sectionVariantsSubtitle',
                'Color-first grouped matrix with variant-specific photos and category sizes.',
              )}{' '}
              ({SIZE_SYSTEMS[activeTemplate.sizeSystemId]?.name}).
            </p>
          </div>
          <span className="shrink-0 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full text-[10px] sm:text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
            Step 6 of 6
          </span>
        </div>

        {/* Variant Mode Selection */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          {[
            { id: 'NONE', label: t('form.variantSingle', 'Single Product (No Variants)') },
            { id: 'SIZE_ONLY', label: t('form.variantSizeOnly', 'Size Only Variants') },
            { id: 'COLOR_ONLY', label: t('form.variantColorOnly', 'Color Only Variants') },
            { id: 'SIZE_AND_COLOR', label: t('form.variantBoth', 'Color + Size Matrix') },
          ].map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => handleVariantModeChange(mode.id as VariantMode)}
              className={`p-3 rounded-2xl border text-left font-bold transition-all cursor-pointer ${
                variantMode === mode.id
                  ? 'border-navy bg-navy text-white shadow-xs ring-2 ring-navy/20'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between">
                <span>{mode.label}</span>
                {variantMode === mode.id && <CheckCircle2 className="w-4 h-4 text-orange" />}
              </div>
            </button>
          ))}
        </div>

        {variantMode === 'NONE' && (
          <div className="space-y-4 pt-2">
            <VariantSizeSelectorPanel
              headingLabel={`${t('form.singleSizeHeading', 'Select the Available Size for this Item *')} (${
                isFootwearProduct
                  ? `${FOOTWEAR_AUDIENCES.find((a) => a.id === footwearAudience)?.label || 'Footwear'} — ${
                      FOOTWEAR_SIZE_STANDARDS.find((s) => s.id === footwearStandard)?.label ||
                      'UK / IND'
                    }`
                  : SIZE_SYSTEMS[activeTemplate.sizeSystemId]?.name
              })`}
              systemBadge={
                isFootwearProduct
                  ? `FOOTWEAR_${footwearAudience}_${footwearStandard}`
                  : activeTemplate.sizeSystemId
              }
              helperText={t(
                'form.singleSizeHelper',
                'Choose the exact size customers will receive (sizes automatically match the selected category: Shoes, Jeans/Pants, Shirts, Lehengas, Sarees, or Kids).',
              )}
              selectionMode="single"
              sizeOptions={activeSizeOptions}
              selectedSizes={singleSize ? [singleSize] : []}
              customSizeInput={singleCustomSizeInput}
              customPlaceholder={
                isFootwearProduct
                  ? 'Custom shoe size (e.g. UK 8.5, US 9.5, EU 41.5, 26.5 CM)'
                  : t(
                      'form.customSizePlaceholder',
                      'Custom size (e.g. Free Size, 5.5m + 0.8m Blouse, Semi-Stitched)',
                    )
              }
              addButtonLabel={t('form.addSizeBtn', 'Add Size')}
              isFootwear={isFootwearProduct}
              footwearStandard={footwearStandard}
              footwearAudience={footwearAudience}
              onChangeFootwearStandard={setFootwearStandard}
              onChangeFootwearAudience={setFootwearAudience}
              onToggleSize={handleSelectSingleSize}
              onChangeCustomSizeInput={setSingleCustomSizeInput}
              onAddCustomSize={handleAddSingleCustomSize}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-xs bg-white border-slate-200">
              {singleSize ? (
                <div className="flex items-center gap-2 text-emerald-700 font-bold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    Selected Product Size: <strong className="text-navy">{singleSize}</strong>
                  </span>
                </div>
              ) : (
                <span className="text-amber-700 font-bold">
                  Please select the 1 available size above before publishing this product.
                </span>
              )}
              {singleSize && (
                <button
                  type="button"
                  onClick={() => setSingleSize('')}
                  className="text-[11px] font-bold text-slate-500 hover:text-rose-600 cursor-pointer"
                >
                  Clear Size
                </button>
              )}
            </div>

            {/* Single Product Color (Optional) */}
            <div className="space-y-3 bg-slate-50 p-4 rounded-2xl border border-slate-200">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block font-bold text-navy uppercase tracking-wider text-xs">
                  {t('form.singleColorHeading', 'Product Color (Optional — Single Color)')}
                </label>
                {singleColor && (
                  <span className="text-[11px] font-bold text-navy">
                    Selected Color: <span className="text-orange">{singleColor}</span>
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {COMMON_COLORS.map((clr) => {
                  const isSelected = singleColor === clr;
                  const hex = COLOR_HEX_MAP[clr] || '#94a3b8';
                  return (
                    <button
                      key={clr}
                      type="button"
                      onClick={() => handleSelectSingleColor(clr)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-xs transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-navy text-white shadow-xs ring-2 ring-navy/20'
                          : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-black/10 shrink-0"
                        style={{ backgroundColor: hex }}
                      />
                      {clr} {isSelected ? '✓' : ''}
                    </button>
                  );
                })}
              </div>

              {singleColor && !COMMON_COLORS.includes(singleColor) && (
                <div className="flex items-center gap-2 pt-1">
                  <span className="text-[10px] font-bold text-slate-500">Custom Color:</span>
                  <button
                    type="button"
                    onClick={() => handleSelectSingleColor(singleColor)}
                    className="px-2.5 py-1 rounded-lg bg-navy text-white font-bold text-[11px] cursor-pointer hover:bg-rose-600 transition-colors"
                    title="Click to remove color"
                  >
                    {singleColor} ✕
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  placeholder="Custom color (e.g. Rust Orange, Teal Green)"
                  value={singleCustomColorInput}
                  onChange={(e) => setSingleCustomColorInput(e.target.value)}
                  onKeyDown={(e) =>
                    e.key === 'Enter' && (e.preventDefault(), handleAddSingleCustomColor())
                  }
                  className="bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-900 font-medium focus:outline-none min-w-[230px]"
                />
                <button
                  type="button"
                  onClick={handleAddSingleCustomColor}
                  className="px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-xs rounded-xl cursor-pointer"
                >
                  {t('form.addColorBtn', 'Add Color')}
                </button>
              </div>
            </div>
          </div>
        )}

        {variantMode !== 'NONE' && (
          <div className="space-y-6 pt-2">
            {/* =========================================================================
                MODE A: COLOR + SIZE MATRIX (SIZE-FIRST WITH INLINE COLOR OPTIONS)
               ========================================================================= */}
            {variantMode === 'SIZE_AND_COLOR' && (
              <>
                {/* Step 1: Select Available Sizes (with UK/US/EU/CM/IND Footwear Standards) */}
                <VariantSizeSelectorPanel
                  headingLabel={`${t('form.step1Sizes', 'Step 1: Select Available Sizes')} (${
                    isFootwearProduct
                      ? `${FOOTWEAR_AUDIENCES.find((a) => a.id === footwearAudience)?.label || 'Footwear'} — ${
                          FOOTWEAR_SIZE_STANDARDS.find((s) => s.id === footwearStandard)?.label ||
                          'UK / IND'
                        }`
                      : SIZE_SYSTEMS[activeTemplate.sizeSystemId]?.name
                  })`}
                  systemBadge={
                    isFootwearProduct
                      ? `FOOTWEAR_${footwearAudience}_${footwearStandard}`
                      : activeTemplate.sizeSystemId
                  }
                  sizeOptions={activeSizeOptions}
                  selectedSizes={selectedSizes}
                  customSizeInput={customSizeInput}
                  customPlaceholder={
                    isFootwearProduct
                      ? 'Custom size (e.g. UK 8.5, US 9.5, EU 41.5, 26.5 CM)'
                      : t('form.customSizePlaceholder', 'Custom size (e.g. Free Size, Plus 46)')
                  }
                  addButtonLabel={t('form.addSizeBtn', 'Add Size')}
                  isFootwear={isFootwearProduct}
                  footwearStandard={footwearStandard}
                  footwearAudience={footwearAudience}
                  onChangeFootwearStandard={setFootwearStandard}
                  onChangeFootwearAudience={setFootwearAudience}
                  onToggleSize={handleToggleSize}
                  onChangeCustomSizeInput={setCustomSizeInput}
                  onAddCustomSize={handleAddCustomSize}
                />

                {/* Step 2: Select Product Colors & Shared Color Photos */}
                <div className="space-y-4 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                  <div>
                    <label className="block font-bold text-navy uppercase tracking-wider text-xs">
                      {t('form.step2Colors', 'Step 2: Select Product Colors')}
                    </label>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Select all colors this product is made in. You can choose which colors are
                      available for each size below.
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {COMMON_COLORS.map((clr) => {
                      const isSelected = selectedColors.includes(clr);
                      const hex = COLOR_HEX_MAP[clr] || '#94a3b8';
                      return (
                        <button
                          key={clr}
                          type="button"
                          onClick={() => handleToggleColor(clr)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-xs transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-navy text-white shadow-xs ring-2 ring-navy/20'
                              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-black/10 shrink-0"
                            style={{ backgroundColor: hex }}
                          />
                          {clr} {isSelected ? '✓' : '+'}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="text"
                      placeholder="Add custom color (e.g. Rust Orange, Teal Green)"
                      value={customColorInput}
                      onChange={(e) => setCustomColorInput(e.target.value)}
                      onKeyDown={(e) =>
                        e.key === 'Enter' && (e.preventDefault(), handleAddCustomColor())
                      }
                      className="bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-900 font-medium focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomColor}
                      className="px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-xs rounded-xl cursor-pointer"
                    >
                      Add Color
                    </button>
                  </div>

                  {/* Shared Color Photos Cards (Multiple Photos per Color) */}
                  {selectedColors.length > 0 && (
                    <div className="pt-3 border-t border-slate-200/80">
                      <div className="flex items-center justify-between mb-2">
                        <label className="block font-bold text-navy text-[11px] uppercase tracking-wider">
                          Color Photos (Upload multiple photos per color — shared across all sizes)
                        </label>
                        <span className="text-[10px] text-slate-400 font-medium">
                          Auto-links all photos to matching color sizes
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {selectedColors.map((clr) => {
                          const firstWithImgs = formData.variants.find(
                            (v: any) => v.color === clr && normalizeVariantImages(v).length > 0,
                          );
                          const clrImages =
                            colorPhotos[clr]?.length > 0
                              ? colorPhotos[clr]
                              : normalizeVariantImages(firstWithImgs);
                          const hex = COLOR_HEX_MAP[clr] || '#94a3b8';

                          return (
                            <div
                              key={clr}
                              className="bg-white border border-slate-200 rounded-xl p-3 space-y-2 shadow-2xs"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span
                                    className="w-3 h-3 rounded-full border border-black/10 shrink-0"
                                    style={{ backgroundColor: hex }}
                                  />
                                  <span className="font-bold text-xs text-navy truncate">
                                    {clr}
                                  </span>
                                </div>
                                {clrImages.length > 0 && (
                                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-full shrink-0">
                                    {clrImages.length} photo{clrImages.length > 1 ? 's' : ''}
                                  </span>
                                )}
                              </div>

                              <VariantMultiPhotoPicker
                                images={clrImages}
                                galleryImages={formData.images}
                                isUploading={colorUploading === clr}
                                label={clr}
                                onUploadFiles={(files) => handleUploadColorPhotos(clr, files)}
                                onToggleGalleryImage={(url) =>
                                  handleToggleGalleryImageForColor(clr, url)
                                }
                                onSetPrimaryImage={(url) => handleSetPrimaryColorPhoto(clr, url)}
                                onRemoveImage={(url) => handleRemoveColorPhoto(clr, url)}
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Step 3: Size-wise Color & Stock Allocation (User's Core Requirement) */}
                {selectedSizes.length > 0 && (
                  <div className="space-y-4 pt-1">
                    {/* Quick Actions Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2.5 bg-orange/5 border border-orange/20 p-3 rounded-2xl">
                      <div className="flex items-center gap-1.5 text-navy font-bold text-xs">
                        <Sparkles className="w-3.5 h-3.5 text-orange" />
                        <span>Quick Actions for All Sizes:</span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleApplyAllColorsToAllSizes}
                          className="px-2.5 py-1 bg-white hover:bg-slate-50 text-navy border border-slate-200 rounded-lg text-xs font-bold cursor-pointer shadow-2xs"
                        >
                          ✓ Select All Colors in All Sizes
                        </button>
                        <button
                          type="button"
                          onClick={handleApplyBasePriceToAllVariants}
                          className="px-2.5 py-1 bg-white hover:bg-slate-50 text-navy border border-slate-200 rounded-lg text-xs font-bold cursor-pointer shadow-2xs"
                        >
                          ₹ Copy Base Price (₹{formData.price || 0})
                        </button>
                      </div>
                    </div>

                    {/* Grouped by Size Cards */}
                    <div className="space-y-3.5">
                      {selectedSizes.map((sz) => {
                        const sizeVariants = formData.variants.filter((v: any) => v.size === sz);
                        const sizeStock = sizeVariants.reduce(
                          (sum: number, v: any) => sum + Number(v.stock || 0),
                          0,
                        );

                        return (
                          <div
                            key={sz}
                            className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3 hover:border-slate-300 transition-all"
                          >
                            {/* Size Header */}
                            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                              <div className="flex items-center gap-2.5">
                                <span className="inline-flex items-center justify-center bg-navy text-white font-black text-xs px-3 py-1 rounded-xl shadow-2xs">
                                  Size: {sz}
                                </span>
                                <span className="text-xs text-slate-500 font-semibold">
                                  {sizeVariants.length} color{sizeVariants.length !== 1 ? 's' : ''}{' '}
                                  available
                                </span>
                              </div>

                              <div className="flex items-center gap-3">
                                <span className="text-xs font-mono font-bold text-slate-700 bg-slate-100 px-2.5 py-1 rounded-lg">
                                  Total Size Stock:{' '}
                                  <strong className="text-navy">{sizeStock}</strong>
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleToggleSize(sz)}
                                  className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                                  title={`Remove Size ${sz}`}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>

                            {/* Available Colors in this Size (Inline Options) */}
                            <div>
                              <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                                Available Colors in Size {sz}:
                              </label>
                              <div className="flex flex-wrap gap-1.5">
                                {selectedColors.map((clr) => {
                                  const isColorInSize = sizeVariants.some(
                                    (v: any) => v.color === clr,
                                  );
                                  const hex = COLOR_HEX_MAP[clr] || '#94a3b8';

                                  return (
                                    <button
                                      key={clr}
                                      type="button"
                                      onClick={() => handleToggleColorForSize(sz, clr)}
                                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-bold text-xs transition-all cursor-pointer ${
                                        isColorInSize
                                          ? 'bg-orange text-white font-black ring-1 ring-orange shadow-2xs'
                                          : 'bg-slate-100 text-slate-600 border border-slate-200 hover:bg-slate-200'
                                      }`}
                                    >
                                      <span
                                        className="w-2 h-2 rounded-full border border-black/10 shrink-0"
                                        style={{ backgroundColor: hex }}
                                      />
                                      {clr} {isColorInSize ? '✓' : '+'}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            {/* Enabled Colors Compact Table */}
                            {sizeVariants.length > 0 ? (
                              <div className="pt-1 overflow-x-auto">
                                <table className="w-full text-left text-xs border-collapse">
                                  <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                                    <tr>
                                      <th className="py-2 px-3">Photo</th>
                                      <th className="py-2 px-3">Color</th>
                                      <th className="py-2 px-3">Price (₹)</th>
                                      <th className="py-2 px-3">Stock Units</th>
                                      <th className="py-2 px-3">SKU</th>
                                      <th className="py-2 px-3 text-right">Remove</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {sizeVariants.map((v: any) => {
                                      const globalIndex = formData.variants.findIndex(
                                        (orig: any) =>
                                          orig.size === v.size && orig.color === v.color,
                                      );
                                      const hex = COLOR_HEX_MAP[v.color] || '#94a3b8';

                                      return (
                                        <tr key={v.color} className="hover:bg-slate-50/50">
                                          <td className="py-2 px-3 min-w-[180px]">
                                            <VariantMultiPhotoPicker
                                              compact
                                              images={normalizeVariantImages(v)}
                                              galleryImages={formData.images}
                                              isUploading={variantUploadingIndex === globalIndex}
                                              label={`${v.size || ''} ${v.color || ''}`.trim()}
                                              onUploadFiles={(files) =>
                                                handleVariantImagesUpload(globalIndex, files)
                                              }
                                              onToggleGalleryImage={(url) =>
                                                handleToggleGalleryImageForVariant(globalIndex, url)
                                              }
                                              onSetPrimaryImage={(url) =>
                                                handleSetPrimaryVariantImage(globalIndex, url)
                                              }
                                              onRemoveImage={(url) =>
                                                handleRemoveVariantImage(globalIndex, url)
                                              }
                                            />
                                          </td>
                                          <td className="py-2 px-3 font-bold text-navy">
                                            <div className="flex items-center gap-1.5">
                                              <span
                                                className="w-2.5 h-2.5 rounded-full border border-black/10 shrink-0"
                                                style={{ backgroundColor: hex }}
                                              />
                                              {v.color}
                                            </div>
                                          </td>
                                          <td className="py-2 px-3">
                                            <input
                                              type="number"
                                              min={1}
                                              value={v.price}
                                              onChange={(e) => {
                                                const val = parseFloat(e.target.value) || 0;
                                                setFormData((prev) => ({
                                                  ...prev,
                                                  variants: prev.variants.map(
                                                    (varItem: any, i: number) =>
                                                      i === globalIndex
                                                        ? { ...varItem, price: val }
                                                        : varItem,
                                                  ),
                                                }));
                                              }}
                                              className="w-24 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-navy font-mono font-bold focus:border-navy focus:bg-white focus:outline-none"
                                            />
                                          </td>
                                          <td className="py-2 px-3">
                                            <input
                                              type="number"
                                              min={0}
                                              value={v.stock}
                                              onChange={(e) => {
                                                const val = parseInt(e.target.value, 10) || 0;
                                                setFormData((prev) => {
                                                  const newVariants = prev.variants.map(
                                                    (varItem: any, i: number) =>
                                                      i === globalIndex
                                                        ? { ...varItem, stock: val }
                                                        : varItem,
                                                  );
                                                  const total = newVariants.reduce(
                                                    (sum: number, item: any) =>
                                                      sum + Number(item.stock || 0),
                                                    0,
                                                  );
                                                  return {
                                                    ...prev,
                                                    variants: newVariants,
                                                    stock: total,
                                                  };
                                                });
                                              }}
                                              className="w-20 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-slate-900 font-mono font-bold focus:border-navy focus:bg-white focus:outline-none"
                                            />
                                          </td>
                                          <td className="py-2 px-3 font-mono text-[11px] text-slate-500 uppercase">
                                            {v.sku ||
                                              `JVK-${(v.color || 'CLR').substring(0, 3).toUpperCase()}-${v.size || 'V'}`}
                                          </td>
                                          <td className="py-2 px-3 text-right">
                                            <button
                                              type="button"
                                              onClick={() => handleToggleColorForSize(sz, v.color)}
                                              className="p-1 text-slate-400 hover:text-rose-600 rounded transition-colors cursor-pointer"
                                              title="Remove color from this size"
                                            >
                                              <X className="w-3.5 h-3.5" />
                                            </button>
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            ) : (
                              <div className="bg-slate-50 p-2.5 rounded-xl text-center text-xs text-slate-400 font-medium border border-dashed border-slate-200">
                                No colors enabled for Size {sz}. Click any color chip above to add
                                it.
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}

            {/* =========================================================================
                MODE B: SIZE ONLY VARIANTS
               ========================================================================= */}
            {variantMode === 'SIZE_ONLY' && (
              <div className="space-y-4">
                <VariantSizeSelectorPanel
                  headingLabel={`Select Available Sizes (${
                    isFootwearProduct
                      ? `${FOOTWEAR_AUDIENCES.find((a) => a.id === footwearAudience)?.label || 'Footwear'} — ${
                          FOOTWEAR_SIZE_STANDARDS.find((s) => s.id === footwearStandard)?.label ||
                          'UK / IND'
                        }`
                      : SIZE_SYSTEMS[activeTemplate.sizeSystemId]?.name
                  })`}
                  systemBadge={
                    isFootwearProduct
                      ? `FOOTWEAR_${footwearAudience}_${footwearStandard}`
                      : activeTemplate.sizeSystemId
                  }
                  sizeOptions={activeSizeOptions}
                  selectedSizes={selectedSizes}
                  customSizeInput={customSizeInput}
                  customPlaceholder={
                    isFootwearProduct
                      ? 'Custom size (e.g. UK 8.5, US 9.5, EU 41.5, 26.5 CM)'
                      : 'Custom size (e.g. Free Size, Plus 46)'
                  }
                  addButtonLabel="Add Size"
                  isFootwear={isFootwearProduct}
                  footwearStandard={footwearStandard}
                  footwearAudience={footwearAudience}
                  onChangeFootwearStandard={setFootwearStandard}
                  onChangeFootwearAudience={setFootwearAudience}
                  onToggleSize={handleToggleSize}
                  onChangeCustomSizeInput={setCustomSizeInput}
                  onAddCustomSize={handleAddCustomSize}
                />

                {formData.variants.length > 0 && (
                  <div className="overflow-x-auto rounded-2xl border border-slate-200 shadow-2xs">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-slate-100 text-slate-700 font-extrabold uppercase tracking-wider text-[10px]">
                        <tr>
                          <th className="p-3">Photos</th>
                          <th className="p-3">Size</th>
                          <th className="p-3">Price (₹)</th>
                          <th className="p-3">Stock Units</th>
                          <th className="p-3">Auto SKU</th>
                          <th className="p-3 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {formData.variants.map((v: any, idx: number) => (
                          <tr key={idx} className="hover:bg-slate-50/70 transition-colors">
                            <td className="p-3 min-w-[200px]">
                              <VariantMultiPhotoPicker
                                compact
                                images={normalizeVariantImages(v)}
                                galleryImages={formData.images}
                                isUploading={variantUploadingIndex === idx}
                                label={v.size || `Size ${idx + 1}`}
                                onUploadFiles={(files) => handleVariantImagesUpload(idx, files)}
                                onToggleGalleryImage={(url) =>
                                  handleToggleGalleryImageForVariant(idx, url)
                                }
                                onSetPrimaryImage={(url) => handleSetPrimaryVariantImage(idx, url)}
                                onRemoveImage={(url) => handleRemoveVariantImage(idx, url)}
                                onCopyToAll={
                                  formData.variants.length > 1
                                    ? () => handleCopyVariantPhotosToAll(idx)
                                    : undefined
                                }
                              />
                            </td>
                            <td className="p-3 font-bold text-slate-800">{v.size}</td>
                            <td className="p-3">
                              <input
                                type="number"
                                min={1}
                                value={v.price}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value) || 0;
                                  setFormData((prev) => ({
                                    ...prev,
                                    variants: prev.variants.map((varItem: any, i: number) =>
                                      i === idx ? { ...varItem, price: val } : varItem,
                                    ),
                                  }));
                                }}
                                className="w-24 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-navy font-mono font-bold focus:border-navy focus:bg-white focus:outline-none"
                              />
                            </td>
                            <td className="p-3">
                              <input
                                type="number"
                                min={0}
                                value={v.stock}
                                onChange={(e) => {
                                  const val = parseInt(e.target.value, 10) || 0;
                                  setFormData((prev) => {
                                    const newVariants = prev.variants.map(
                                      (varItem: any, i: number) =>
                                        i === idx ? { ...varItem, stock: val } : varItem,
                                    );
                                    const total = newVariants.reduce(
                                      (sum: number, item: any) => sum + Number(item.stock || 0),
                                      0,
                                    );
                                    return {
                                      ...prev,
                                      variants: newVariants,
                                      stock: total,
                                    };
                                  });
                                }}
                                className="w-20 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-900 font-mono font-bold focus:border-navy focus:bg-white focus:outline-none"
                              />
                            </td>
                            <td className="p-3 font-mono text-[11px] text-slate-500 uppercase">
                              {v.sku || `JVK-SZ-${v.size || 'V'}`}
                            </td>
                            <td className="p-3 text-right">
                              <button
                                type="button"
                                onClick={() => handleRemoveVariantRow(idx)}
                                className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* =========================================================================
                MODE C: COLOR ONLY VARIANTS
               ========================================================================= */}
            {variantMode === 'COLOR_ONLY' && (
              <div className="space-y-4">
                <div className="space-y-3 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                  <label className="block font-bold text-navy uppercase tracking-wider text-xs">
                    Select Available Colors
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {COMMON_COLORS.map((clr) => {
                      const isSelected = selectedColors.includes(clr);
                      const hex = COLOR_HEX_MAP[clr] || '#94a3b8';
                      return (
                        <button
                          key={clr}
                          type="button"
                          onClick={() => handleToggleColor(clr)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-xs transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-navy text-white shadow-xs ring-2 ring-navy/20'
                              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-black/10 shrink-0"
                            style={{ backgroundColor: hex }}
                          />
                          {clr} {isSelected ? '✓' : '+'}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2 pt-2">
                    <input
                      type="text"
                      placeholder="Add custom color (e.g. Rust Orange, Teal Green)"
                      value={customColorInput}
                      onChange={(e) => setCustomColorInput(e.target.value)}
                      onKeyDown={(e) =>
                        e.key === 'Enter' && (e.preventDefault(), handleAddCustomColor())
                      }
                      className="bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-900 font-medium focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomColor}
                      className="px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-xs rounded-xl cursor-pointer"
                    >
                      Add Color
                    </button>
                  </div>
                </div>

                {formData.variants.length > 0 && (
                  <div className="overflow-x-auto rounded-2xl border border-slate-200 shadow-2xs">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-slate-100 text-slate-700 font-extrabold uppercase tracking-wider text-[10px]">
                        <tr>
                          <th className="p-3">Color Photos</th>
                          <th className="p-3">Color</th>
                          <th className="p-3">Price (₹)</th>
                          <th className="p-3">Stock Units</th>
                          <th className="p-3">Auto SKU</th>
                          <th className="p-3 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {formData.variants.map((v: any, idx: number) => {
                          const isUploadingThis = variantUploadingIndex === idx;
                          const hex = COLOR_HEX_MAP[v.color] || '#94a3b8';

                          return (
                            <tr key={idx} className="hover:bg-slate-50/70 transition-colors">
                              <td className="p-3 min-w-[200px]">
                                <VariantMultiPhotoPicker
                                  compact
                                  images={normalizeVariantImages(v)}
                                  galleryImages={formData.images}
                                  isUploading={isUploadingThis}
                                  label={v.color || `Color ${idx + 1}`}
                                  onUploadFiles={(files) => handleVariantImagesUpload(idx, files)}
                                  onToggleGalleryImage={(url) =>
                                    handleToggleGalleryImageForVariant(idx, url)
                                  }
                                  onSetPrimaryImage={(url) =>
                                    handleSetPrimaryVariantImage(idx, url)
                                  }
                                  onRemoveImage={(url) => handleRemoveVariantImage(idx, url)}
                                />
                              </td>

                              <td className="p-3 font-bold text-navy">
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className="w-2.5 h-2.5 rounded-full border border-black/10 shrink-0"
                                    style={{ backgroundColor: hex }}
                                  />
                                  {v.color || '-'}
                                </div>
                              </td>
                              <td className="p-3">
                                <input
                                  type="number"
                                  min={1}
                                  value={v.price}
                                  onChange={(e) => {
                                    const val = parseFloat(e.target.value) || 0;
                                    setFormData((prev) => ({
                                      ...prev,
                                      variants: prev.variants.map((varItem: any, i: number) =>
                                        i === idx ? { ...varItem, price: val } : varItem,
                                      ),
                                    }));
                                  }}
                                  className="w-24 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-navy font-mono font-bold focus:border-navy focus:bg-white focus:outline-none"
                                />
                              </td>
                              <td className="p-3">
                                <input
                                  type="number"
                                  min={0}
                                  value={v.stock}
                                  onChange={(e) => {
                                    const val = parseInt(e.target.value, 10) || 0;
                                    setFormData((prev) => {
                                      const newVariants = prev.variants.map(
                                        (varItem: any, i: number) =>
                                          i === idx ? { ...varItem, stock: val } : varItem,
                                      );
                                      const total = newVariants.reduce(
                                        (sum: number, item: any) => sum + Number(item.stock || 0),
                                        0,
                                      );
                                      return {
                                        ...prev,
                                        variants: newVariants,
                                        stock: total,
                                      };
                                    });
                                  }}
                                  className="w-20 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-900 font-mono font-bold focus:border-navy focus:bg-white focus:outline-none"
                                />
                              </td>
                              <td className="p-3 font-mono text-[11px] text-slate-500 uppercase">
                                {v.sku ||
                                  `JVK-${(v.color || 'CLR').substring(0, 3).toUpperCase()}-V`}
                              </td>
                              <td className="p-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveVariantRow(idx)}
                                  className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* SECTION 7: ENTERPRISE SEO SEARCH ENGINE METADATA */}
      <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-4 sm:p-5 shadow-xs space-y-3.5 sm:space-y-4">
        <div className="flex items-start sm:items-center justify-between border-b border-slate-100 pb-2.5 gap-2">
          <div className="min-w-0 pr-1">
            <h2 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-navy flex items-center gap-1.5 sm:gap-2">
              <Globe className="w-4 h-4 text-orange shrink-0" /> Section 7: Enterprise SEO & Search
              Engine Keywords
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Search engine meta tags and focus keywords to improve visibility on Google search and
              store discovery.
            </p>
          </div>
          <span className="shrink-0 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full text-[10px] sm:text-[11px] font-bold bg-slate-100 text-slate-500 border border-slate-200 whitespace-nowrap">
            Optional SEO
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2">
              SEO Meta Title
            </label>
            <input
              type="text"
              placeholder="e.g. Royal Banarasi Silk Saree | JiivaaKart"
              value={formData.metaTitle}
              onChange={(e) => setFormData({ ...formData, metaTitle: e.target.value })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 focus:border-navy focus:bg-white focus:outline-none transition-all font-medium"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2">
              Primary Focus Keyword
            </label>
            <input
              type="text"
              placeholder="e.g. Pure Banarasi Silk Saree"
              value={formData.focusKeyword}
              onChange={(e) => setFormData({ ...formData, focusKeyword: e.target.value })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 focus:border-navy focus:bg-white focus:outline-none transition-all font-medium"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2">
              SEO Meta Description
            </label>
            <textarea
              rows={2}
              placeholder="Handcrafted pure Banarasi silk saree with gold embroidery. Free shipping across India."
              value={formData.metaDescription}
              onChange={(e) => setFormData({ ...formData, metaDescription: e.target.value })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 focus:border-navy focus:bg-white focus:outline-none transition-all font-medium"
            />
          </div>
        </div>
      </div>

      {/* BOTTOM ACTION BAR */}
      <div className="sticky bottom-4 z-20 bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-xl flex flex-col sm:flex-row items-center justify-between gap-3.5">
        <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-start">
          <Link
            href={backHref}
            className="text-xs font-bold text-slate-500 hover:text-navy flex items-center gap-1.5 transition-colors p-1"
          >
            <ArrowLeft className="w-4 h-4" /> {t('form.cancel', 'Cancel & Back to Products')}
          </Link>
          <span className="text-[11px] text-slate-400 hidden sm:inline">
            Review all sections before final submission
          </span>
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto">
          {draftStatus === 'saved' && lastSavedTime && (
            <span className="text-[11px] font-semibold text-emerald-600 hidden md:flex items-center gap-1.5 bg-emerald-50 px-3 py-2 rounded-xl border border-emerald-200">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" /> Progress auto-saved
            </span>
          )}
          <button
            type="submit"
            disabled={isSubmitting || (adminShopMode && !resolvedTargetShopId)}
            className="w-full sm:w-auto px-8 py-3 bg-orange hover:bg-orange/90 text-white font-extrabold text-sm rounded-xl transition-all flex items-center justify-center gap-2.5 shadow-md shadow-orange/20 cursor-pointer active:scale-95 disabled:opacity-50"
          >
            {isSubmitting ? (
              <span>{t('form.saving', 'Saving product...')}</span>
            ) : (
              <>
                <Send className="w-4 h-4 text-white" />{' '}
                {adminShopMode
                  ? resolvedTargetShop
                    ? productId
                      ? `Update ${resolvedTargetShop.name} Listing`
                      : adminPublishStatus === 'draft'
                        ? `Save Draft for ${resolvedTargetShop.name}`
                        : `Publish to ${resolvedTargetShop.name}`
                    : 'Select Target Shop First'
                  : productId
                    ? t('form.pageTitleEdit', 'Update Listing')
                    : t('form.saveActive', 'Publish Product')}
              </>
            )}
          </button>
        </div>
      </div>

      {/* AI Studio Enhancer Modal (Bria Product Shot & Studio Cutout) */}
      <AiStudioEnhancerModal
        isOpen={isAiStudioModalOpen}
        onClose={() => {
          setIsAiStudioModalOpen(false);
          setAiStudioTargetUrl(undefined);
        }}
        initialImageUrl={aiStudioTargetUrl}
        productName={formData.name}
        productCategory={activeTemplate?.name}
        onApply={handleApplyStudioEnhancedPhoto}
      />
    </form>
  );
}
