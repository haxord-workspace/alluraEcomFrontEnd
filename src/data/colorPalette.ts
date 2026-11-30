import { normalizeHex } from '../utils/colorConversion';

export const SIZE_PRESETS = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', 'Free Size'];

// Named colours offered before the advanced colour picker existed. No longer shown as
// suggestions anywhere — kept only so older products/orders that stored one of these
// bare names (no hex attached) still resolve a swatch colour.
const LEGACY_COLOR_HEX: Record<string, string> = {
  black: '#1C1B1A', white: '#FFFFFF', ivory: '#FFFFF0', cream: '#F3E9D2', beige: '#D9C9B4',
  gold: '#C9A24B', silver: '#C0C0C0', grey: '#8A8A8A', red: '#B3202A', maroon: '#6B1E23',
  wine: '#5A1A2B', pink: '#E8A0B4', peach: '#F4B79A', orange: '#E07B39', yellow: '#E8C547',
  mustard: '#C9A227', green: '#2F6B3F', mint: '#A8D5BA', olive: '#6B6B2F', teal: '#1F6F6B',
  'sky blue': '#8EC5E8', blue: '#2B4C9B', navy: '#151F30', lavender: '#B9A6D9', purple: '#5B2A6E',
  brown: '#561C08', 'rose gold': '#B76E79', 'rani pink': '#C71585', 'bottle green': '#004225',
  'emerald green': '#046307', 'pista green': '#93C572', rust: '#B7410E', coral: '#FF6F61',
  turquoise: '#40E0D0', indigo: '#2E3192', champagne: '#F7E7CE', mauve: '#915F6D', copper: '#B87333',
};

export interface DecodedColor {
  name: string;
  hex?: string;
}

// A variant colour is stored as a single string on the backend (`attributes.color`).
// To carry an exact custom HEX without a backend/schema change, the hex is encoded as a
// trailing "#RRGGBB" on that string, e.g. "Bottle Green #0F5132". Plain names (no hex, or
// legacy data saved before this feature existed) decode to just { name }.
const HEX_SUFFIX_RE = /\s#([0-9A-Fa-f]{6})$/;

export const encodeColor = (name: string, hex?: string): string => {
  const trimmedName = (name || '').trim();
  const normalized = hex ? normalizeHex(hex) : null;
  if (!normalized) return trimmedName;
  return trimmedName ? `${trimmedName} ${normalized}` : normalized;
};

export const decodeColor = (value?: string): DecodedColor => {
  const trimmed = (value || '').trim();
  const match = trimmed.match(HEX_SUFFIX_RE);
  if (match) {
    return { name: trimmed.slice(0, match.index).trim(), hex: `#${match[1].toUpperCase()}` };
  }
  return { name: trimmed, hex: undefined };
};

/** Hex to draw a swatch for a variant colour string (encoded or legacy plain name), or undefined if unknown */
export const colorHex = (value?: string): string | undefined => {
  if (!value) return undefined;
  const { name, hex } = decodeColor(value);
  return hex || LEGACY_COLOR_HEX[name.toLowerCase()];
};

// ────────────────────────────────────────────────────────────
// SUGGESTED FASHION COLOUR PALETTE
// Predefined women's-fashion colours offered as quick-pick suggestions alongside the
// custom colour picker (see ColorPicker.tsx). Grouped into categories for browsing.
// ────────────────────────────────────────────────────────────

export type SuggestedColorCategory =
  | 'basic'
  | 'neutral'
  | 'pink'
  | 'purple'
  | 'blueGreen'
  | 'warmEarthy'
  | 'special';

export interface SuggestedColor {
  name: string;
  hex: string;
  category: SuggestedColorCategory;
}

export const SUGGESTED_COLOR_CATEGORIES: { id: SuggestedColorCategory; label: string }[] = [
  { id: 'basic', label: 'Basic' },
  { id: 'neutral', label: 'Neutral' },
  { id: 'pink', label: 'Pink' },
  { id: 'purple', label: 'Purple' },
  { id: 'blueGreen', label: 'Blue & Green' },
  { id: 'warmEarthy', label: 'Warm & Earthy' },
  { id: 'special', label: 'Special' },
];

export const SUGGESTED_COLORS: SuggestedColor[] = [
  // A. Basic & Classic
  { name: 'Red', hex: '#EF2222', category: 'basic' },
  { name: 'Blue', hex: '#1649E8', category: 'basic' },
  { name: 'Yellow', hex: '#F5DF00', category: 'basic' },
  { name: 'Green', hex: '#12852B', category: 'basic' },
  { name: 'Orange', hex: '#F59E0B', category: 'basic' },
  { name: 'Black', hex: '#000000', category: 'basic' },
  { name: 'White', hex: '#FFFFFF', category: 'basic' },
  { name: 'Gray', hex: '#808080', category: 'basic' },
  { name: 'Navy', hex: '#172554', category: 'basic' },
  { name: 'Brown', hex: '#8B4513', category: 'basic' },

  // B. Elegant & Neutral
  { name: 'Ivory', hex: '#FFFFF0', category: 'neutral' },
  { name: 'Cream', hex: '#FFFDD0', category: 'neutral' },
  { name: 'Beige', hex: '#F5F5DC', category: 'neutral' },
  { name: 'Off White', hex: '#F8F7F2', category: 'neutral' },
  { name: 'Champagne', hex: '#F1D6B8', category: 'neutral' },
  { name: 'Taupe', hex: '#8B7D72', category: 'neutral' },
  { name: 'Mocha', hex: '#967969', category: 'neutral' },
  { name: 'Camel', hex: '#C19A6B', category: 'neutral' },
  { name: 'Coffee', hex: '#6F4E37', category: 'neutral' },
  { name: 'Chocolate', hex: '#5D321E', category: 'neutral' },

  // C. Pink & Romantic
  { name: 'Baby Pink', hex: '#F4C2D7', category: 'pink' },
  { name: 'Blush Pink', hex: '#F8C8DC', category: 'pink' },
  { name: 'Rose Pink', hex: '#F4A6B8', category: 'pink' },
  { name: 'Dusty Rose', hex: '#DCAE96', category: 'pink' },
  { name: 'Coral Pink', hex: '#F88379', category: 'pink' },
  { name: 'Salmon', hex: '#FA8072', category: 'pink' },
  { name: 'Peach', hex: '#FFCBA4', category: 'pink' },
  { name: 'Hot Pink', hex: '#FF69B4', category: 'pink' },
  { name: 'Magenta', hex: '#D000A8', category: 'pink' },
  { name: 'Fuchsia', hex: '#FF00FF', category: 'pink' },

  // D. Purple & Lavender
  { name: 'Lavender', hex: '#E6E6FA', category: 'purple' },
  { name: 'Lilac', hex: '#C8A2C8', category: 'purple' },
  { name: 'Mauve', hex: '#E0B0FF', category: 'purple' },
  { name: 'Plum', hex: '#8E4585', category: 'purple' },
  { name: 'Violet', hex: '#8F00FF', category: 'purple' },
  { name: 'Indigo', hex: '#4B0082', category: 'purple' },
  { name: 'Orchid', hex: '#DA70D6', category: 'purple' },
  { name: 'Periwinkle', hex: '#CCCCFF', category: 'purple' },

  // E. Blue & Green Fashion
  { name: 'Sky Blue', hex: '#87CEEB', category: 'blueGreen' },
  { name: 'Baby Blue', hex: '#BFEFFF', category: 'blueGreen' },
  { name: 'Powder Blue', hex: '#B0E0E6', category: 'blueGreen' },
  { name: 'Royal Blue', hex: '#4169E1', category: 'blueGreen' },
  { name: 'Turquoise', hex: '#40E0D0', category: 'blueGreen' },
  { name: 'Teal', hex: '#008080', category: 'blueGreen' },
  { name: 'Aqua', hex: '#00FFFF', category: 'blueGreen' },
  { name: 'Mint', hex: '#98FFCC', category: 'blueGreen' },
  { name: 'Sage Green', hex: '#9CAF88', category: 'blueGreen' },
  { name: 'Olive', hex: '#808000', category: 'blueGreen' },
  { name: 'Lime', hex: '#7FFF00', category: 'blueGreen' },
  { name: 'Emerald Green', hex: '#50C878', category: 'blueGreen' },
  { name: 'Forest Green', hex: '#228B22', category: 'blueGreen' },

  // F. Red, Earthy & Warm
  { name: 'Maroon', hex: '#800000', category: 'warmEarthy' },
  { name: 'Burgundy', hex: '#800020', category: 'warmEarthy' },
  { name: 'Wine', hex: '#722F37', category: 'warmEarthy' },
  { name: 'Cherry Red', hex: '#B00020', category: 'warmEarthy' },
  { name: 'Rust', hex: '#B7410E', category: 'warmEarthy' },
  { name: 'Terracotta', hex: '#E2725B', category: 'warmEarthy' },
  { name: 'Brick Red', hex: '#A52A2A', category: 'warmEarthy' },
  { name: 'Burnt Orange', hex: '#CC5500', category: 'warmEarthy' },
  { name: 'Mustard', hex: '#E1AD01', category: 'warmEarthy' },
  { name: 'Golden Yellow', hex: '#FFC928', category: 'warmEarthy' },

  // G. Modern & Special
  { name: 'Charcoal', hex: '#36454F', category: 'special' },
  { name: 'Silver', hex: '#C0C0C0', category: 'special' },
  { name: 'Gold', hex: '#D4AF37', category: 'special' },
  { name: 'Khaki', hex: '#C3B091', category: 'special' },
  { name: 'Petrol Blue', hex: '#005F6B', category: 'special' },
  { name: 'Sea Green', hex: '#2E8B57', category: 'special' },
  { name: 'Dusty Blue', hex: '#7A9EAF', category: 'special' },
  { name: 'Powder Pink', hex: '#FADADD', category: 'special' },
];
