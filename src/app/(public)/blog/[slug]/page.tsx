import { ArrowLeft, Calendar, Clock, Sparkles, Tag, User } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { Breadcrumb } from '@/components/ui/breadcrumb';
import { generateBreadcrumbSchema, JsonLd, SEO_CONSTANTS } from '@/features/seo';
import {
  BlogCard,
  getBlogCategoryStyles,
} from '@/frontend/features/blog/components/BlogHighlightSection';
import { BLOG_POSTS, getBlogPostBySlug } from '@/shared/config/blog-posts';

interface Props {
  params: Promise<{ slug: string }>;
}

export function generateStaticParams() {
  return BLOG_POSTS.filter((p) => !p.externalUrl).map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const post = getBlogPostBySlug(slug);
  if (!post) {
    return { title: 'Article Not Found' };
  }

  return {
    title: {
      absolute: `${post.title} | JiivaaKart Blog`,
    },
    description: post.excerpt,
    keywords: post.tags,
    alternates: {
      canonical: `${SEO_CONSTANTS.SITE_URL}/blog/${post.slug}`,
    },
    openGraph: {
      title: post.title,
      description: post.excerpt,
      url: `${SEO_CONSTANTS.SITE_URL}/blog/${post.slug}`,
      type: 'article',
      publishedTime: post.publishedAt,
      authors: [post.author],
    },
  };
}

export default async function BlogArticlePage({ params }: Props) {
  const { slug } = await params;
  const post = getBlogPostBySlug(slug);
  if (!post) {
    notFound();
  }

  const styles = getBlogCategoryStyles(post.category);
  const relatedPosts = BLOG_POSTS.filter((p) => p.slug !== post.slug).slice(0, 3);

  const breadcrumbSchema = generateBreadcrumbSchema([
    { name: 'Home', url: '/' },
    { name: 'Blog', url: '/blog' },
    { name: post.title, url: `/blog/${post.slug}` },
  ]);

  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: post.title,
    description: post.excerpt,
    datePublished: post.publishedAt,
    author: {
      '@type': 'Organization',
      name: post.author,
    },
    publisher: {
      '@type': 'Organization',
      name: SEO_CONSTANTS.SITE_NAME,
      url: SEO_CONSTANTS.SITE_URL,
      logo: {
        '@type': 'ImageObject',
        url: SEO_CONSTANTS.ORGANIZATION.LOGO,
      },
    },
    mainEntityOfPage: `${SEO_CONSTANTS.SITE_URL}/blog/${post.slug}`,
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-16">
      <JsonLd data={[breadcrumbSchema, articleSchema]} />

      <div className="bg-white border-b border-slate-200">
        <Breadcrumb
          items={[
            { label: 'Home', href: '/' },
            { label: 'Blog', href: '/blog' },
            { label: post.title },
          ]}
          className="mx-auto max-w-4xl px-4 md:px-6 py-3"
        />
      </div>

      <article className="mx-auto max-w-4xl px-4 md:px-6 pt-8 space-y-8">
        <Link
          href="/blog"
          className="inline-flex items-center gap-1.5 text-xs font-extrabold text-navy hover:text-orange transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to All Articles</span>
        </Link>

        <header
          className={`rounded-3xl bg-gradient-to-br ${styles.gradient} text-white p-6 sm:p-10 shadow-lg space-y-4`}
        >
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 backdrop-blur-xs text-[11px] font-extrabold uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5" />
            {post.category}
          </span>

          <h1 className="text-2xl sm:text-4xl font-black tracking-tight leading-tight">
            {post.title}
          </h1>

          <p className="text-sm sm:text-base text-white/85 leading-relaxed">{post.excerpt}</p>

          <div className="flex flex-wrap items-center gap-4 pt-2 text-xs font-semibold text-white/85">
            <span className="inline-flex items-center gap-1.5">
              <User className="w-3.5 h-3.5" />
              {post.author}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" />
              {post.publishedAt}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              {post.readTime}
            </span>
          </div>
        </header>

        <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-10 shadow-xs space-y-7">
          {post.sections.map((section) => (
            <section key={section.heading} className="space-y-3">
              <h2 className="text-lg sm:text-xl font-black text-navy tracking-tight">
                {section.heading}
              </h2>
              {section.paragraphs.map((para, idx) => (
                <p key={idx} className="text-sm sm:text-base text-slate-700 leading-relaxed">
                  {para}
                </p>
              ))}
            </section>
          ))}

          {post.tags.length > 0 && (
            <div className="pt-5 border-t border-slate-100 flex flex-wrap items-center gap-2">
              <Tag className="w-3.5 h-3.5 text-slate-400" />
              {post.tags.map((tag) => (
                <span
                  key={tag}
                  className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-[11px] font-bold"
                >
                  #{tag}
                </span>
              ))}
            </div>
          )}

          <div className="rounded-2xl bg-slate-900 text-white p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <h3 className="font-extrabold text-sm sm:text-base">
                Shop Verified Indian Boutiques on JiivaaKart
              </h3>
              <p className="text-xs text-white/75 mt-0.5">
                Explore authentic ethnic wear, kurtis, menswear &amp; footwear with Pan-India
                delivery.
              </p>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <Link
                href="/shop"
                className="px-4 py-2 rounded-xl bg-orange hover:bg-orange-600 text-white text-xs font-extrabold transition-colors"
              >
                Shop Now
              </Link>
              <Link
                href="/become-seller"
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-extrabold transition-colors"
              >
                Become a Seller
              </Link>
            </div>
          </div>
        </div>

        {relatedPosts.length > 0 && (
          <section className="space-y-4 pt-4">
            <h2 className="text-lg sm:text-xl font-black text-navy">More from JiivaaKart Blog</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {relatedPosts.map((rel) => (
                <BlogCard key={rel.slug} post={rel} />
              ))}
            </div>
          </section>
        )}
      </article>
    </div>
  );
}
