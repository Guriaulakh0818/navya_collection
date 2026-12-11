import { Metadata } from 'next';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';

import { getCategoryResolvedData } from '@/backend/services/category-catalog.service';
import { Breadcrumb } from '@/components/ui/breadcrumb';
import { CATEGORY_ALIAS_MAP } from '@/config/categories.config';
import { CATEGORIES, findCategoryBySlug } from '@/features/categories/constants/category.constants';
import { CategoryFilteredView } from '@/frontend/features/categories/components/CategoryFilteredView';
import {
  generateCategoryJsonLdSchemas,
  generateCategoryMetadata,
  JsonLd,
} from '@/frontend/features/seo';

type Props = {
  params: Promise<{ slug: string }>;
  searchParams?: Promise<{ gender?: string }>;
};

export const revalidate = 300; // Incremental Static Revalidation (ISR) every 5 minutes
export const dynamicParams = true;

export async function generateStaticParams() {
  const slugs = new Set<string>();
  CATEGORIES.forEach((cat) => {
    if (cat.slug) slugs.add(cat.slug);
    (cat.subCategories || []).forEach((sub) => {
      if (sub.slug) slugs.add(sub.slug);
    });
  });
  return Array.from(slugs).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const cleanSlug = (slug || '').toLowerCase().trim();

  if (CATEGORY_ALIAS_MAP[cleanSlug]) {
    const targetSlug = CATEGORY_ALIAS_MAP[cleanSlug];
    const destinationUrl =
      targetSlug === 'shop'
        ? 'https://jiivaakart.com/shop'
        : `https://jiivaakart.com/category/${targetSlug}`;
    return {
      title: `Redirecting... | JiivaaKart`,
      alternates: {
        canonical: destinationUrl,
      },
      robots: {
        index: false,
        follow: true,
      },
    };
  }

  try {
    const { dbCategory, products } = await getCategoryResolvedData(cleanSlug);

    if (dbCategory) {
      if (dbCategory.status === 'inactive') {
        return {
          title: 'Category Not Available | JiivaaKart',
          robots: { index: false, follow: false },
        };
      }

      return generateCategoryMetadata(
        {
          id: dbCategory.id,
          name: dbCategory.name,
          slug: dbCategory.slug,
          description: dbCategory.description,
          image: dbCategory.image,
          metaTitle: dbCategory.metaTitle,
          metaDescription: dbCategory.metaDescription,
          metaKeywords: dbCategory.metaKeywords,
          canonicalUrl: dbCategory.canonicalUrl,
          status: dbCategory.status,
        },
        {
          slug: cleanSlug,
          parentName: dbCategory.parent?.name,
          hasPublicProducts: products.length > 0,
        },
      );
    }

    const constCategory = findCategoryBySlug(cleanSlug);
    if (constCategory) {
      return generateCategoryMetadata(
        {
          id: constCategory.id,
          name: constCategory.name,
          slug: constCategory.slug,
          description: constCategory.description,
          image: constCategory.image,
          banner: constCategory.banner,
          status: 'active',
        },
        {
          slug: cleanSlug,
          parentName: constCategory.parentName,
          hasPublicProducts: products.length > 0,
        },
      );
    }
  } catch (err) {
    console.error('Failed to query DB category for metadata:', err);
  }

  return {
    title: 'Category Not Found | JiivaaKart',
    description: 'The requested category does not exist on JiivaaKart.',
    robots: { index: false, follow: false },
  };
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const resolvedSearchParams = searchParams ? await searchParams : {};
  const rawGender = (resolvedSearchParams.gender || '').toLowerCase().trim();
  const initialGender: 'all' | 'men' | 'women' | 'unisex' =
    rawGender === 'men' || rawGender === 'women' || rawGender === 'unisex' ? rawGender : 'all';
  const cleanSlug = (slug || '').toLowerCase().trim();

  if (CATEGORY_ALIAS_MAP[cleanSlug]) {
    const targetSlug = CATEGORY_ALIAS_MAP[cleanSlug];
    const destinationPath = targetSlug === 'shop' ? '/shop' : `/category/${targetSlug}`;
    permanentRedirect(destinationPath);
  }

  let resolved: { dbCategory: any; category: any; products: any[] } = {
    dbCategory: null,
    category: null,
    products: [],
  };
  try {
    resolved = await getCategoryResolvedData(cleanSlug);
  } catch (err) {
    console.error('Failed to load category page data:', err);
  }

  if (resolved.dbCategory && resolved.dbCategory.status === 'inactive') {
    notFound();
  }

  const category = resolved.category;
  if (!category) {
    notFound();
  }

  const allProducts = resolved.products;

  // Derive the matching parent category group for explorer back link
  let groupParam = 'spotlight';
  const normSlug = cleanSlug;
  const normParent = (category.parentSlug || '').toLowerCase();
  const normName = (category.name || '').toLowerCase();

  if (
    normSlug.includes('footwear') ||
    normParent.includes('footwear') ||
    normSlug.includes('shoe') ||
    normSlug.includes('sneaker') ||
    normSlug.includes('heel') ||
    normSlug.includes('flat') ||
    normSlug.includes('jutti') ||
    normSlug.includes('mojari') ||
    normSlug.includes('loafer') ||
    normSlug.includes('sandal') ||
    normSlug.includes('flip-flop') ||
    normSlug.includes('boot')
  ) {
    groupParam = 'footwear';
  } else if (
    normSlug.includes('accessories') ||
    normParent.includes('accessories') ||
    normSlug.includes('wallet') ||
    normSlug.includes('belt') ||
    normSlug.includes('watch') ||
    normSlug.includes('sunglass') ||
    normSlug.includes('jewellery') ||
    normSlug.includes('bag') ||
    normSlug.includes('clutch') ||
    normSlug.includes('scarf') ||
    normSlug.includes('stole') ||
    normSlug.includes('caps-hats') ||
    normSlug.includes('ties') ||
    normSlug.includes('hair-acc') ||
    normSlug.includes('groom-acc')
  ) {
    groupParam = 'accessories';
  } else if (
    normSlug.startsWith('women') ||
    normParent.startsWith('women') ||
    normSlug.includes('saree') ||
    normSlug.includes('lehenga') ||
    normSlug.includes('kurti') ||
    normSlug.includes('dupatt') ||
    normSlug.includes('gown') ||
    normName.includes('women') ||
    normName.includes('saree') ||
    normName.includes('lehenga') ||
    normName.includes('kurti')
  ) {
    groupParam = 'women';
  } else if (
    normSlug.startsWith('men') ||
    normParent.startsWith('men') ||
    normSlug.includes('shirt') ||
    normSlug.includes('polo') ||
    normSlug.includes('kurta') ||
    normSlug.includes('blazer') ||
    normName.includes('men') ||
    normName.includes('shirt') ||
    normName.includes('kurta')
  ) {
    groupParam = 'men';
  } else if (
    normSlug.startsWith('kids') ||
    normParent.startsWith('kids') ||
    normSlug.startsWith('baby') ||
    normSlug.startsWith('boy') ||
    normSlug.startsWith('girl') ||
    normName.includes('kid') ||
    normName.includes('baby') ||
    normName.includes('boy') ||
    normName.includes('girl')
  ) {
    groupParam = 'kids';
  }

  const breadcrumbItems: { label: string; href?: string }[] = [
    { label: 'Home', href: '/' },
    { label: 'Categories', href: `/category?group=${groupParam}` },
  ];

  if (category.parentName && category.parentSlug) {
    breadcrumbItems.push({
      label: category.parentName,
      href: `/category/${category.parentSlug}`,
    });
  }

  breadcrumbItems.push({ label: category.name });

  // Generate Schema.org structured data (BreadcrumbList + ItemList)
  const categoryJsonLd = generateCategoryJsonLdSchemas({
    category: {
      id: category.id,
      name: category.name,
      slug: category.slug,
      description: category.description,
      image: category.image,
      banner: category.banner,
      parent:
        category.parentName && category.parentSlug
          ? {
              id: category.parentId || '',
              name: category.parentName,
              slug: category.parentSlug,
            }
          : null,
    },
    parentCategory:
      category.parentName && category.parentSlug
        ? {
            name: category.parentName,
            slug: category.parentSlug,
          }
        : null,
    products: allProducts,
    canonicalUrl: `https://jiivaakart.com/category/${category.slug}`,
  });

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-16">
      {/* Category Schema.org Structured Data */}
      <JsonLd data={categoryJsonLd} />

      <div className="bg-white border-b border-slate-200/80">
        <Breadcrumb
          items={breadcrumbItems}
          className="mx-auto max-w-[1440px] px-4 md:px-6 py-2.5"
        />
      </div>

      <div className="mx-auto max-w-[1440px] px-4 md:px-6 pt-3 pb-8 space-y-3">
        {/* Clean, compact Category Heading */}
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 pb-1.5 border-b border-slate-200">
          <div className="flex items-baseline gap-2.5">
            <h1 className="text-xl sm:text-2xl font-black text-navy tracking-tight">
              {category.name}
            </h1>
            <span className="text-xs sm:text-sm font-semibold text-slate-500">
              ({allProducts.length} items)
            </span>
          </div>
          {category.description && (
            <p className="text-xs text-slate-500 max-w-xl line-clamp-1 hidden sm:block">
              {category.description}
            </p>
          )}
        </div>

        {/* Subcategories Quick Filter Pills (if present) */}
        {category.subCategories && category.subCategories.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
            {category.subCategories.map((sub: any) => {
              const isActive = sub.slug === cleanSlug;
              return (
                <Link
                  key={sub.id}
                  href={`/category/${sub.slug}`}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold shrink-0 transition-all border shadow-2xs ${
                    isActive
                      ? 'bg-navy text-white border-navy shadow-xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-orange hover:text-orange'
                  }`}
                >
                  <span>{sub.name}</span>
                  {sub.badge && (
                    <span className="px-1.5 py-0.2 rounded-full text-[9px] font-black uppercase bg-orange text-white">
                      {sub.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        )}

        {/* Main Category Filtered View with Faceted Sidebar & Mobile Dual-Pane Drawer */}
        <CategoryFilteredView
          initialProducts={allProducts}
          category={category}
          initialGender={initialGender}
        />
      </div>
    </div>
  );
}
