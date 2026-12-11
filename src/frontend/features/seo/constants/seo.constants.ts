import { SOCIAL_LINKS } from '@/shared/config/site-links';

export const SEO_CONSTANTS = {
  SITE_NAME: 'JiivaaKart',
  ALTERNATE_NAMES: ['Jiivaakart', 'Jivaakart', 'Jiivaa Kart', 'JiivaaKart India'] as string[],
  DEFAULT_TITLE:
    'JiivaaKart | Style That Speaks | Buy Local Boutique Fashion & Ethnic Wear Online India',
  TITLE_TEMPLATE: '%s | JiivaaKart',
  DEFAULT_DESCRIPTION:
    'Shop authentic women ethnic wear, designer sarees, boutique kurtis, and men casual fashion from top verified local boutiques across India with fast nationwide delivery.',
  SITE_URL: process.env.NEXT_PUBLIC_APP_URL || 'https://jiivaakart.com',
  DEFAULT_OG_IMAGE: 'https://jiivaakart.com/og-image.jpg',
  TWITTER_HANDLE: undefined,
  THEME_COLOR: '#183A73',
  DEFAULT_LOCALE: 'en_IN',
  ORGANIZATION: {
    NAME: 'JiivaaKart',
    LEGAL_NAME: 'JiivaaKart Private Limited',
    URL: 'https://jiivaakart.com',
    LOGO: 'https://jiivaakart.com/logos/jiivaakart-primary.png',
    FOUNDING_DATE: '2022',
    TELEPHONE: '+91-9053883125',
    EMAIL: 'helpdesk@jiivaakart.com',
    ADDRESS: {
      STREET_ADDRESS: 'Main Market',
      ADDRESS_LOCALITY: 'Fatehabad',
      ADDRESS_REGION: 'Haryana',
      POSTAL_CODE: '125050',
      ADDRESS_COUNTRY: 'IN',
    },
    SAME_AS: SOCIAL_LINKS.map((link) => link.href),
  },
  DEFAULT_KEYWORDS: [
    'JiivaaKart',
    'Jiivaakart',
    'Jivaakart',
    'Style That Speaks',
    'buy clothes from local shops India',
    'local boutiques online',
    'Indian ethnic wear shopping',
    'designer sarees online',
    'boutique kurtis India',
    'men ethnic wear online',
    'kids festive fashion',
    'fashion marketplace India',
    'verified Indian boutiques',
  ],
};
