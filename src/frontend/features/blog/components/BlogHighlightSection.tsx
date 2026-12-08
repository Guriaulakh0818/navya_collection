import { ArrowRight, BookOpen, Clock, ExternalLink, Sparkles } from 'lucide-react';
import Link from 'next/link';

import { BLOG_POSTS, type BlogPostEntry } from '@/shared/config/blog-posts';

export function getBlogCategoryStyles(category: BlogPostEntry['category']) {
  switch (category) {
    case 'Style Guides':
      return {
        gradient: 'from-orange/90 via-amber-500 to-rose-500',
        pill: 'bg-orange/10 text-orange border-orange/20',
      };
    case 'Boutique Stories':
      return {
        gradient: 'from-navy via-slate-800 to-indigo-900',
        pill: 'bg-navy/10 text-navy border-navy/20',
      };
    case 'Seller Growth':
      return {
        gradient: 'from-emerald-700 via-teal-700 to-cyan-800',
        pill: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    case 'External Press':
      return {
        gradient: 'from-purple-700 via-fuchsia-700 to-pink-600',
        pill: 'bg-purple-50 text-purple-700 border-purple-200',
      };
    case 'Shopping Tips':
    default:
      return {
        gradient: 'from-sky-700 via-blue-800 to-navy',
        pill: 'bg-sky-50 text-sky-700 border-sky-200',
      };
  }
}

export function BlogCard({ post }: { post: BlogPostEntry }) {
  const styles = getBlogCategoryStyles(post.category);
  const isExternal = Boolean(post.externalUrl);
  const href = post.externalUrl || `/blog/${post.slug}`;

  const CardInner = (
    <article className="group h-full bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs hover:shadow-lg hover:border-orange/40 transition-all flex flex-col">
      <div
        className={`relative h-36 bg-gradient-to-br ${styles.gradient} p-4 flex flex-col justify-between text-white`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/15 backdrop-blur-xs text-[10px] font-extrabold uppercase tracking-wider">
            <Sparkles className="w-3 h-3" />
            {post.category}
          </span>
          {isExternal && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/25 text-[10px] font-bold">
              {post.externalPlatform || 'External'}
              <ExternalLink className="w-2.5 h-2.5" />
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 text-[11px] font-semibold text-white/85">
          <Clock className="w-3.5 h-3.5" />
          <span>{post.readTime}</span>
          <span>•</span>
          <span>{post.publishedAt}</span>
        </div>
      </div>

      <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3">
        <div className="space-y-2">
          <h3 className="font-extrabold text-sm sm:text-base text-navy group-hover:text-orange transition-colors line-clamp-2 leading-snug">
            {post.title}
          </h3>
          <p className="text-xs text-slate-600 line-clamp-3 leading-relaxed">{post.excerpt}</p>
        </div>

        <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs font-extrabold text-orange">
          <span>{isExternal ? `Read on ${post.externalPlatform || 'Blog'}` : 'Read Article'}</span>
          <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
        </div>
      </div>
    </article>
  );

  if (isExternal) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className="block h-full">
        {CardInner}
      </a>
    );
  }

  return (
    <Link href={href} className="block h-full">
      {CardInner}
    </Link>
  );
}

export function BlogHighlightSection() {
  const featuredPosts = BLOG_POSTS.slice(0, 3);
  if (featuredPosts.length === 0) return null;

  return (
    <section className="space-y-5 my-8 sm:my-10">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-xl bg-orange/10 text-orange shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg sm:text-2xl font-black text-navy tracking-tight">
              JiivaaKart Style Journal &amp; Blog
            </h2>
            <p className="text-xs text-slate-500">
              Fashion guides, boutique stories, and smart shopping tips from across India
            </p>
          </div>
        </div>

        <Link
          href="/blog"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-orange text-xs font-extrabold text-navy hover:text-orange transition-colors shrink-0 shadow-2xs"
        >
          <span>View All Blogs</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
        {featuredPosts.map((post) => (
          <BlogCard key={post.slug} post={post} />
        ))}
      </div>
    </section>
  );
}
