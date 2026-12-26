export interface GalleryAsset {
  label: string;
  category: 'Bakery' | 'Sweets' | 'Namkeen';
  url: string;
}

export const BAKERY_HERO_IMAGE = '/src/assets/images/bakery_showcase_hero_1798267732796.jpg';

export const PRODUCT_IMAGE_GALLERY: GalleryAsset[] = [
  {
    label: 'Chocolate Truffle Cake',
    category: 'Bakery',
    url: '/src/assets/images/chocolate_truffle_cake_1798267731825.jpg',
  },
  {
    label: 'Croissants & Cookies',
    category: 'Bakery',
    url: '/src/assets/images/bakery_croissant_cookies_1798267732288.jpg',
  },
  {
    label: 'Bakery Counter Showcase',
    category: 'Bakery',
    url: '/src/assets/images/bakery_showcase_hero_1798267732796.jpg',
  },
  {
    label: 'Kaju Katli',
    category: 'Sweets',
    url: '/src/assets/images/kaju_katli_sweet_1798263621325.jpg',
  },
  {
    label: 'Kesar Peda',
    category: 'Sweets',
    url: '/src/assets/images/kesar_peda_sweet_1798263622696.jpg',
  },
  {
    label: 'Gulab Jamun',
    category: 'Sweets',
    url: '/src/assets/images/gulab_jamun_sweet_1798263622557.jpg',
  },
  {
    label: 'Besan Ladoo',
    category: 'Sweets',
    url: '/src/assets/images/besan_ladoo_sweet_1798263624138.jpg',
  },
  {
    label: 'Bikaneri Bhujia',
    category: 'Namkeen',
    url: '/src/assets/images/bikaneri_bhujia_namkeen_1798263623023.jpg',
  },
];

const KEYWORD_MATCHERS: Array<{ keywords: string[]; url: string }> = [
  {
    keywords: ['cake', 'pastry', 'truffle', 'brownie', 'muffin', 'cupcake', 'gateau', 'torte'],
    url: '/src/assets/images/chocolate_truffle_cake_1798267731825.jpg',
  },
  {
    keywords: [
      'croissant',
      'cookie',
      'biscuit',
      'puff',
      'khari',
      'rusk',
      'bread',
      'bun',
      'toast',
      'pav',
      'bakery',
      'bake',
      'pie',
      'tart',
      'donut',
      'doughnut',
      'roll',
    ],
    url: '/src/assets/images/bakery_croissant_cookies_1798267732288.jpg',
  },
  {
    keywords: ['kaju', 'katli', 'barfi', 'burfi', 'cashew', 'pista'],
    url: '/src/assets/images/kaju_katli_sweet_1798263621325.jpg',
  },
  {
    keywords: ['peda', 'kesar', 'mawa', 'khoya', 'milk cake', 'kalakand'],
    url: '/src/assets/images/kesar_peda_sweet_1798263622696.jpg',
  },
  {
    keywords: ['gulab', 'jamun', 'rasgulla', 'rasmalai', 'chamcham', 'kala jamun'],
    url: '/src/assets/images/gulab_jamun_sweet_1798263622557.jpg',
  },
  {
    keywords: ['ladoo', 'laddu', 'besan', 'motichoor', 'boondi', 'mysore'],
    url: '/src/assets/images/besan_ladoo_sweet_1798263624138.jpg',
  },
  {
    keywords: ['bhujia', 'namkeen', 'mixture', 'sev', 'farsan', 'chivda', 'snacks', 'snack', 'bhel'],
    url: '/src/assets/images/bikaneri_bhujia_namkeen_1798263623023.jpg',
  },
];

export function resolveProductImage(product: {
  name?: string;
  category?: string;
  imageUrl?: string;
}): string {
  const explicit = product.imageUrl?.trim();
  if (explicit) return explicit;

  const haystack = `${product.name || ''} ${product.category || ''}`.toLowerCase();
  for (const entry of KEYWORD_MATCHERS) {
    if (entry.keywords.some((kw) => haystack.includes(kw))) {
      return entry.url;
    }
  }

  return '';
}
