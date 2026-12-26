import { NextRequest, NextResponse } from 'next/server';

import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/session';
import {
  buildStructuredProductDescription,
  resolveAndEnrichProductDetails,
} from '@/shared/utils/product-metadata-enrichment';

export const maxDuration = 30;

interface GenerateDescriptionPayload {
  title: string;
  brand?: string;
  shopId?: string;
  shopName?: string;
  category?: string;
  department?: string;
  fabric?: string;
  pattern?: string;
  color?: string;
  variantColors?: string[];
  sareeType?: string;
  occasion?: string;
  attributes?: Record<string, any>;
  currentDescription?: string;
  tone?: 'royal' | 'bullet' | 'seo';
}

/**
 * High-precision Boutique Product Copywriting Engine
 * Produces accurate, GMC-compliant product descriptions using real title,
 * variant, fabric, color, and pattern attributes without generic placeholders.
 */
function generateBoutiqueDescription(payload: GenerateDescriptionPayload): {
  description: string;
  metaDescription: string;
  keywords: string[];
  color?: string;
  material?: string;
  pattern?: string;
} {
  const enriched = resolveAndEnrichProductDetails({
    title: payload.title,
    description: undefined,
    category: payload.category,
    department: payload.department,
    brand: payload.brand,
    shopName: payload.shopName,
    fabric: payload.fabric,
    pattern: payload.pattern,
    color: payload.color,
    variantColors: payload.variantColors,
    occasion: payload.occasion,
    attributes: payload.attributes,
  });

  const description = buildStructuredProductDescription({
    title: payload.title,
    brand: enriched.brand,
    category: payload.category,
    department: payload.department,
    fabric: enriched.material,
    pattern: enriched.pattern,
    color: enriched.color,
    occasion: enriched.occasion,
    tone: payload.tone || 'royal',
  });

  const keywords = Array.from(
    new Set([
      payload.title.trim().toLowerCase(),
      (payload.category || '').trim().toLowerCase(),
      enriched.material
        ? `${enriched.material.toLowerCase()} ${(payload.category || 'fashion').trim().toLowerCase()}`
        : '',
      enriched.color
        ? `${enriched.color.toLowerCase()} ${(payload.category || 'fashion').trim().toLowerCase()}`
        : '',
      enriched.pattern ? enriched.pattern.toLowerCase() : '',
      'jiivaakart',
      enriched.brand.toLowerCase(),
      (payload.brand || '').trim().toLowerCase(),
    ]),
  ).filter(Boolean);

  return {
    description,
    metaDescription: enriched.metaDescription,
    keywords,
    color: enriched.color,
    material: enriched.material,
    pattern: enriched.pattern,
  };
}

/**
 * Optional Live LLM Enrichment (via Hugging Face or OpenAI or Gemini if configured)
 */
async function tryLiveLLMGeneration(
  payload: GenerateDescriptionPayload,
  resolvedMeta?: { color?: string; material?: string; pattern?: string },
): Promise<string | null> {
  const token =
    process.env.HUGGINGFACE_API_TOKEN?.trim() ||
    process.env.HF_TOKEN?.trim() ||
    process.env.HUGGING_FACE_TOKEN?.trim();

  if (!token) return null;

  try {
    const shopLabel = (payload.shopName || '').trim();
    const prompt = `You are a fashion e-commerce copywriter for "JiivaaKart".
Write a clear, accurate, SEO-friendly product description for:
Product Title: ${payload.title}
Boutique / Shop Name: ${shopLabel || payload.brand || 'JiivaaKart'}
Brand: ${payload.brand || shopLabel || 'JiivaaKart'}
Category: ${payload.category || 'Fashion Apparel'}
Material / Fabric: ${resolvedMeta?.material || payload.fabric || 'Cotton Blend'}
Pattern: ${resolvedMeta?.pattern || payload.pattern || 'Solid'}
Color: ${resolvedMeta?.color || payload.color || 'Multicolor'}
Occasion: ${payload.occasion || 'Casual & Festive Wear'}
Existing Seller Notes: ${payload.currentDescription || 'None'}

Format with:
1. A concise 2-line opening overview
2. Product Specifications (bullet points explicitly stating Color, Material, and Pattern)
3. Styling Advice
4. Care Instructions

Never invent mismatched garment types (e.g. do not call a shirt or kurti a saree). Return strictly the description text without conversational filler.`;

    // Attempt fast inference with a strict 4-second abort signal
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000);

    const res = await fetch('https://router.huggingface.co/hf-inference/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: 'Qwen/Qwen2.5-72B-Instruct',
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 500,
        temperature: 0.7,
      }),
    });
    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json();
      const content = data.choices?.[0]?.message?.content?.trim();
      if (content && content.length > 80) {
        return content;
      }
    }
  } catch {
    // If live call fails or times out, silently fallback to boutique generator
  }

  return null;
}

export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json(
        { success: false, message: 'Authentication required. Please log in.' },
        { status: 401 },
      );
    }

    const payload: GenerateDescriptionPayload = await request.json();

    if (!payload.title || !payload.title.trim()) {
      return NextResponse.json(
        {
          success: false,
          message: 'Please provide a Product Title first so AI can generate tailored description.',
        },
        { status: 400 },
      );
    }

    // Resolve the actual seller's Shop Name from DB so another shop's name never leaks in
    const isAdmin = ['ADMIN', 'SUPER_ADMIN', 'OWNER', 'SUPERVISOR'].includes(
      String(user.role || '').toUpperCase(),
    );
    let resolvedShopName = '';
    try {
      if (payload.shopId) {
        const shopById = await prisma.shop.findFirst({
          where: {
            id: payload.shopId,
            deletedAt: null,
            ...(!isAdmin ? { ownerId: user.id } : {}),
          },
          select: { name: true },
        });
        resolvedShopName = shopById?.name?.trim() || '';
      }
      if (!resolvedShopName) {
        const userShop = await prisma.shop.findFirst({
          where: { ownerId: user.id, deletedAt: null },
          select: { name: true },
        });
        resolvedShopName = userShop?.name?.trim() || '';
      }
    } catch {
      // Non-fatal fallback below
    }

    const enrichedPayload: GenerateDescriptionPayload = {
      ...payload,
      shopName: resolvedShopName || (payload.shopName || '').trim() || undefined,
    };

    // Generate accurate, GMC-compliant description via Boutique Engine
    const boutiqueResult = generateBoutiqueDescription(enrichedPayload);

    // Attempt optional live LLM if available; if not or if it takes too long, use boutique result
    const liveLLMText = await tryLiveLLMGeneration(enrichedPayload, {
      color: boutiqueResult.color,
      material: boutiqueResult.material,
      pattern: boutiqueResult.pattern,
    });
    const finalDescription = liveLLMText || boutiqueResult.description;

    return NextResponse.json({
      success: true,
      data: {
        description: finalDescription,
        metaDescription: boutiqueResult.metaDescription,
        keywords: boutiqueResult.keywords.join(', '),
        extractedColor: boutiqueResult.color,
        extractedMaterial: boutiqueResult.material,
        extractedPattern: boutiqueResult.pattern,
        source: liveLLMText ? 'ai-live' : 'boutique-engine',
      },
    });
  } catch (error: any) {
    console.error('AI Description Generation error:', error);
    return NextResponse.json(
      {
        success: false,
        message: error.message || 'Failed to generate product description.',
      },
      { status: 500 },
    );
  }
}
