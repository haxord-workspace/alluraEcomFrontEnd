import type { LucideIcon } from 'lucide-react';
import {
  Droplets,
  Waves,
  Sparkles,
  Thermometer,
  ShieldOff,
  Sun,
  Wind,
  Snowflake,
  Feather,
  Layers,
  RefreshCw,
  Ban,
  Minus,
  Flame,
  Gauge,
  FlipHorizontal,
  XCircle,
} from 'lucide-react';
import type { CareIcon, Product, ProductAdditionalDetail, StitchingType } from '../types';
import type { StorePolicies } from '../service/store';

export interface ProductDetailRow {
  label: string;
  value: string;
}

export interface CareSymbolConfig {
  code: CareIcon;
  label: string;
  icon: LucideIcon;
  sentence: string;
  enabled: boolean;
}

export interface ProductCareItem {
  code: CareIcon;
  label: string;
}

export interface ProductAccordionData {
  details: ProductDetailRow[];
  description?: string;
  note?: string;
  care: ProductCareItem[];
  careText?: string;
  returnsText: string;
  returnsPolicyUrl: string | null;
  shippingPoints: string[];
}

export const STITCHING_LABELS: Record<StitchingType, string> = {
  STITCHED: 'Stitched',
  SEMI_STITCHED: 'Semi-stitched',
  UNSTITCHED: 'Unstitched',
};

export const MAX_CARE_ICONS = 17;

export const CARE_SYMBOLS: CareSymbolConfig[] = [
  // Currently supported by backend (enabled: true)
  {
    code: 'HAND_WASH',
    label: 'Hand wash',
    icon: Droplets,
    sentence: 'Hand wash cold with a mild detergent.',
    enabled: true,
  },
  {
    code: 'MACHINE_WASH',
    label: 'Machine wash',
    icon: Waves,
    sentence: 'Machine wash gently in cold water.',
    enabled: true,
  },
  {
    code: 'DRY_CLEAN',
    label: 'Dry clean only',
    icon: Sparkles,
    sentence: 'Dry clean only.',
    enabled: true,
  },
  {
    code: 'IRON_LOW_HEAT',
    label: 'Iron on low heat',
    icon: Thermometer,
    sentence: 'Iron on low heat.',
    enabled: true,
  },
  {
    code: 'DO_NOT_BLEACH',
    label: 'Do not bleach',
    icon: ShieldOff,
    sentence: 'Do not bleach.',
    enabled: true,
  },
  {
    code: 'DRY_IN_SHADE',
    label: 'Dry in shade',
    icon: Sun,
    sentence: 'Dry in the shade away from direct sunlight.',
    enabled: true,
  },
  {
    code: 'DO_NOT_TUMBLE_DRY',
    label: 'Do not tumble dry',
    icon: Wind,
    sentence: 'Do not tumble dry.',
    enabled: true,
  },
  // Prepared for future backend support (enabled: false)
  {
    code: 'WASH_COLD',
    label: 'Wash cold',
    icon: Snowflake,
    sentence: 'Wash in cold water.',
    enabled: true,
  },
  {
    code: 'GENTLE_WASH',
    label: 'Gentle wash',
    icon: Feather,
    sentence: 'Use a gentle wash cycle.',
    enabled: true,
  },
  {
    code: 'WASH_SEPARATELY',
    label: 'Wash separately',
    icon: Layers,
    sentence: 'Wash separately from other colours.',
    enabled: true,
  },
  {
    code: 'WASH_INSIDE_OUT',
    label: 'Wash inside out',
    icon: RefreshCw,
    sentence: 'Wash inside out.',
    enabled: true,
  },
  {
    code: 'DO_NOT_WRING',
    label: 'Do not wring',
    icon: Ban,
    sentence: 'Do not wring or twist.',
    enabled: true,
  },
  {
    code: 'DRY_FLAT',
    label: 'Dry flat',
    icon: Minus,
    sentence: 'Dry flat on a clean surface.',
    enabled: true,
  },
  {
    code: 'DO_NOT_IRON',
    label: 'Do not iron',
    icon: Flame,
    sentence: 'Do not iron.',
    enabled: true,
  },
  {
    code: 'IRON_MEDIUM_HEAT',
    label: 'Iron on medium heat',
    icon: Gauge,
    sentence: 'Iron on medium heat.',
    enabled: true,
  },
  {
    code: 'IRON_REVERSE_SIDE',
    label: 'Iron on reverse side',
    icon: FlipHorizontal,
    sentence: 'Iron on the reverse side.',
    enabled: true,
  },
  {
    code: 'DO_NOT_DRY_CLEAN',
    label: 'Do not dry clean',
    icon: XCircle,
    sentence: 'Do not dry clean.',
    enabled: true,
  },
];

export const CARE_SYMBOL_BY_CODE: Record<string, CareSymbolConfig> = Object.fromEntries(
  CARE_SYMBOLS.map(s => [s.code, s])
);

export const ENABLED_CARE_SYMBOLS: CareSymbolConfig[] = CARE_SYMBOLS.filter(s => s.enabled);

export const buildCareInstructionsFromIcons = (codes: CareIcon[]): string =>
  CARE_SYMBOLS.filter(s => codes.includes(s.code))
    .map(s => s.sentence)
    .join(' ');

/** Built-in default returns/exchange text from the storefront's existing Exchange Guidelines. */
export const DEFAULT_RETURNS_TEXT =
  '7-day hassle-free exchange for size or alternative designs (no returns). Product tags and original boutique invoice must be intact. WhatsApp us directly at +91 9037991774 to initiate an exchange.';

const clean = (val: unknown): string => (typeof val === 'string' ? val.trim() : '');

const normalizeReturnsPolicyUrl = (url: unknown): string | null => {
  const trimmed = clean(url);
  if (!trimmed) return null;
  if (trimmed.startsWith('/') || trimmed.startsWith('https://')) return trimmed;
  return null;
};

/**
 * Normalizes real backend Product & StorePolicies fields into the accordion shape.
 * Missing fields remain omitted so the UI hides their rows cleanly.
 */
export const buildProductAccordionData = (params: {
  product: Product;
  policies?: StorePolicies | null;
  storeAddress?: string;
}): ProductAccordionData => {
  const { product, policies, storeAddress } = params;

  const details: ProductDetailRow[] = [];

  // Style = product.sku (always shown)
  details.push({ label: 'Style', value: clean(product.sku) || '—' });

  const typeValue = clean(product.subcategory) || clean(product.category);
  if (typeValue) details.push({ label: 'Type', value: typeValue });

  const fabricValue = clean(product.fabricDetails);
  if (fabricValue) details.push({ label: 'Fabric', value: fabricValue });

  const stitchingValue = product.stitchingType ? STITCHING_LABELS[product.stitchingType] : '';
  if (stitchingValue) details.push({ label: 'Stitching', value: stitchingValue });

  if (Array.isArray(product.additionalDetails)) {
    product.additionalDetails.forEach((item: ProductAdditionalDetail) => {
      const label = clean(item?.label);
      const value = clean(item?.value);
      if (label && value) {
        details.push({ label, value });
      }
    });
  }

  const care: ProductCareItem[] = [];
  if (Array.isArray(product.careIcons)) {
    product.careIcons.forEach(code => {
      const entry = CARE_SYMBOL_BY_CODE[code];
      if (entry) {
        care.push({ code: entry.code, label: entry.label });
      }
    });
  }

  const returnsText =
    clean(product.returnsNote) ||
    clean(policies?.returnsPolicyText) ||
    DEFAULT_RETURNS_TEXT;

  // When policies isn't loaded yet, fall back to the existing canonical route '/pages/exchange-returns';
  // if policies explicitly sets returnsPolicyUrl to null, hide the link.
  const returnsPolicyUrl =
    policies && 'returnsPolicyUrl' in policies
      ? normalizeReturnsPolicyUrl(policies.returnsPolicyUrl)
      : '/pages/exchange-returns';

  return {
    details,
    description: clean(product.description) || undefined,
    note: clean(product.productNote) || undefined,
    care,
    careText: clean(product.careInstructions) || undefined,
    returnsText,
    returnsPolicyUrl,
    shippingPoints: [
      'Fast delivery across Malappuram & Kerala in 2-3 business days.',
      'All India courier express delivery in 4-6 business days.',
      `In-store pickup available at Allura Boutique${storeAddress ? `, ${storeAddress}` : ''}.`,
    ],
  };
};
