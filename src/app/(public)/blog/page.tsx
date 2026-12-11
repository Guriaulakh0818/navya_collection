import { BookOpen, Sparkles } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';

import { Breadcrumb } from '@/components/ui/breadcrumb';
import { generateBreadcrumbSchema, JsonLd, SEO_CONSTANTS } from '@/features/seo';
import { BlogIndexClient } from '@/frontend/features/blog/components/BlogIndexClient';
import { BLOG_POSTS } from '@/shared/config/blog-posts';

export const metadata: Metadata = {
  title: {
    absolute: 'JiivaaKart Style Journal & Boutique Fashion Blog | JiivaaKart',
  },
  description:
    'Read fashion styling guides, boutique partner stories, ethnic wear tips, and shopping advice from JiivaaKart across India.',
  alternates: {
    canonical: `${SEO_CONSTANTS.SITE_URL}/blog`,
  },
  openGraph: {
    title: 'JiivaaKart Style Journal & Boutique Fashion Blog',
    description:
      'Fashion styling guides, verified Indian boutique spotlights, and e-commerce seller growth stories.',
    url: `${SEO_CONSTANTS.SITE_URL}/blog`,
    siteName: SEO_CONSTANTS.SITE_NAME,
    type: 'website',
  },
};

export default function BlogIndexPage() {
  const breadcrumbSchema = generateBreadcrumbSchema([
    { name: 'Home', url: '/' },
    { name: 'Blog & Style Journal', url: '/blog' },
  ]);

  const blogSchema = {
    '@context': 'https://schema.org',
    '@type': 'Blog',
    name: 'JiivaaKart Style Journal',
    description:
      'Fashion styling guides, boutique partner stories, and smart ethnic wear shopping insights from JiivaaKart.',
    url: `${SEO_CONSTANTS.SITE_URL}/blog`,
    publisher: {
      '@type': 'Organization',
      name: SEO_CONSTANTS.SITE_NAME,
      url: SEO_CONSTANTS.SITE_URL,
    },
    blogPost: BLOG_POSTS.filter((p) => !p.externalUrl).map((p) => ({
      '@type': 'BlogPosting',
      headline: p.title,
      description: p.excerpt,
      datePublished: p.publishedAt,
      author: {
        '@type': 'Organization',
        name: p.author,
      },
      url: `${SEO_CONSTANTS.SITE_URL}/blog/${p.slug}`,
    })),
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-16">
      <JsonLd data={[breadcrumbSchema, blogSchema]} />

      <div className="bg-white border-b border-slate-200">
        <Breadcrumb
          items={[{ label: 'Home', href: '/' }, { label: 'Blog & Style Journal' }]}
          className="mx-auto max-w-[1440px] px-4 md:px-6 py-3"
        />
      </div>

      <div className="mx-auto max-w-[1440px] px-4 md:px-6 pt-8 space-y-8">
        <section className="rounded-3xl bg-gradient-to-br from-navy via-slate-900 to-slate-950 text-white p-6 sm:p-10 shadow-lg border border-white/10">
          <div className="max-w-3xl space-y-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-orange/15 border border-orange/30 text-orange text-xs font-extrabold uppercase tracking-wider">
              <BookOpen className="w-3.5 h-3.5" />
              <span>JiivaaKart Style Journal</span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-black tracking-tight">
              Fashion Guides, Boutique Stories &amp; Shopping Insights
            </h1>
            <p className="text-sm text-white/75 leading-relaxed">
              Explore styling guides for ethnic &amp; western wear, behind-the-scenes stories from
              Indian boutique owners, and tips for selling or shopping safely online.
            </p>
            <div className="pt-2 flex flex-wrap gap-3">
              <Link
                href="/shop"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-orange hover:bg-orange-600 text-white text-xs font-extrabold transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Explore Boutique Catalog</span>
              </Link>
              <Link
                href="/become-seller"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 text-white text-xs font-extrabold transition-colors"
              >
                <span>Sell Your Boutique Online</span>
              </Link>
            </div>
          </div>
        </section>

        <BlogIndexClient posts={BLOG_POSTS} />
      </div>
    </div>
  );
}
