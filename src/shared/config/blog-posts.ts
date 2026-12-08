export interface BlogPostEntry {
  slug: string;
  title: string;
  excerpt: string;
  category:
    'Style Guides' | 'Boutique Stories' | 'Shopping Tips' | 'Seller Growth' | 'External Press';
  publishedAt: string;
  readTime: string;
  author: string;
  coverImage?: string;
  tags: string[];
  /** Optional external blog URL (Medium, LinkedIn, Substack, Hashnode, Blogger, etc.) */
  externalUrl?: string;
  /** Display label for external source platform */
  externalPlatform?: string;
  sections: Array<{
    heading: string;
    paragraphs: string[];
  }>;
}

export const BLOG_POSTS: BlogPostEntry[] = [
  {
    slug: 'why-indian-boutique-fashion-beats-mass-produced-fast-fashion',
    title: 'Why Verified Local Boutiques Beat Mass-Produced Fast Fashion in India',
    excerpt:
      'Discover how shopping directly from regional boutiques on JiivaaKart gives you better fabric, authentic craftsmanship, and transparent boutique pricing across India.',
    category: 'Boutique Stories',
    publishedAt: '2026-12-01',
    readTime: '4 min read',
    author: 'JiivaaKart Editorial',
    tags: ['Indian Boutiques', 'Ethnic Wear', 'Handcrafted Fashion', 'JiivaaKart'],
    sections: [
      {
        heading: 'Direct Access to Trusted City Boutiques',
        paragraphs: [
          'Across cities like Hisar, Fatehabad, Jaipur, Surat, and Delhi, family-run boutiques and independent designers curate fabrics and fits you rarely find in generic warehouse marketplaces.',
          'JiivaaKart connects these verified brick-and-mortar boutiques directly to shoppers across India with transparent pricing, verified seller checks, and doorstep delivery.',
        ],
      },
      {
        heading: 'Better Stitch Quality, Authentic Prints & Fair Value',
        paragraphs: [
          'Instead of inflated middleman markups, every boutique partner sets honest store pricing while maintaining real garment inspection before dispatch.',
          'Whether you are shopping for daily cotton kurtis, festive Anarkalis, or tailored menswear, buying directly from a verified boutique store ensures higher repeat wear quality.',
        ],
      },
      {
        heading: 'Safe Checkout with COD & Easy Returns',
        paragraphs: [
          'With Razorpay UPI/cards, verified Cash on Delivery, live BharatShip & Shiprocket courier tracking, and a clear 3-day return / 7-day exchange policy, online boutique shopping is effortless.',
        ],
      },
    ],
  },
  {
    slug: 'festive-kurti-and-saree-styling-guide-2026',
    title: 'Festive & Everyday Kurti Styling Guide: Fabrics, Fits & Footwear Pairings',
    excerpt:
      'From breathable summer cotton kurtis to zari-border festive sarees and handcrafted juttis — a practical styling checklist for every Indian wardrobe.',
    category: 'Style Guides',
    publishedAt: '2026-11-26',
    readTime: '5 min read',
    author: 'Style Desk at JiivaaKart',
    tags: ['Kurtis', 'Sarees', 'Juttis', 'Style Guide'],
    sections: [
      {
        heading: '1. Pick Fabrics Based on Climate & Occasion',
        paragraphs: [
          'For all-day office or college wear, combed cotton, rayon blends, and linen kurtis keep airflow comfortable while holding crisp drape.',
          'For weddings, sangeet nights, and pujas, look for Chanderi silk blends, Banarasi zari weaves, and light organza dupattas that elevate simple silhouettes immediately.',
        ],
      },
      {
        heading: '2. Pair Silhouettes with the Right Footwear',
        paragraphs: [
          'Straight-cut kurtis and cigarette pants pair sharply with embroidered Punjabi juttis or block-heel mules, while flowy Anarkali sets shine with metallic wedges or Kolhapuri flats.',
        ],
      },
      {
        heading: '3. Build a Budget-Smart Capsule',
        paragraphs: [
          'Explore JiivaaKart’s curated Under ₹499, Under ₹999, and Boutique Luxury collections to mix everyday staples with two standout festive outfits without overspending.',
        ],
      },
    ],
  },
  {
    slug: 'how-local-clothing-stores-sell-online-on-jiivaakart',
    title: 'How Local Clothing Stores & Boutiques Can Sell Pan-India on JiivaaKart',
    excerpt:
      'A step-by-step guide for Indian boutique owners to register their shop, verify KYC, list catalogs, and ship across 27,000+ pincodes.',
    category: 'Seller Growth',
    publishedAt: '2026-11-18',
    readTime: '4 min read',
    author: 'JiivaaKart Partner Team',
    tags: ['Sell Online', 'Boutique Partners', 'MSME', 'Udyam', 'GST'],
    sections: [
      {
        heading: 'Zero Technical Hassle — Go Live in Minutes',
        paragraphs: [
          'Local shop owners often struggle with complex e-commerce websites, courier tie-ups, and payment gateway approvals. JiivaaKart handles storefront hosting, Razorpay settlements, and multi-courier pickup from your shop doorstep.',
        ],
      },
      {
        heading: 'Sell Within Your State with Udyam/PAN or Pan-India with GST',
        paragraphs: [
          'Boutiques without GST can still sell within their home state cleanly using PAN/Udyam compliance, while GST-verified stores unlock Pan-India delivery across every state.',
        ],
      },
      {
        heading: 'Automated Courier Rates, Labels & Payout Tracking',
        paragraphs: [
          'Every approved seller gets a dedicated pickup hub ID, automated courier rate comparison, instant shipping label downloads, and transparent settlement reports inside the Seller Dashboard.',
        ],
      },
    ],
  },
  {
    slug: 'how-to-check-size-fabric-and-delivery-before-ordering-online',
    title: '5 Smart Checks Before Ordering Ethnic & Boutique Wear Online',
    excerpt:
      'Avoid size surprises and delivery delays with these 5 quick checks: bust/waist chart matching, fabric care tags, boutique verification badges, and pincode EDD.',
    category: 'Shopping Tips',
    publishedAt: '2026-11-10',
    readTime: '3 min read',
    author: 'JiivaaKart Customer Care',
    tags: ['Shopping Tips', 'Size Guide', 'Verified Sellers', 'COD'],
    sections: [
      {
        heading: 'Check Fabric & Wash Instructions First',
        paragraphs: [
          'Pure cotton may soften slightly after the first wash, whereas georgette and silk-blend garments keep fixed drape. Always read the fabric and care summary on the product card.',
        ],
      },
      {
        heading: 'Verify Pincode Delivery & COD Availability',
        paragraphs: [
          'Use your delivery state filter and product pincode checker before checkout so you see exact estimated delivery days and Cash on Delivery availability for your area.',
        ],
      },
    ],
  },
];

export function getBlogPostBySlug(slug: string): BlogPostEntry | undefined {
  return BLOG_POSTS.find((post) => post.slug === slug);
}
