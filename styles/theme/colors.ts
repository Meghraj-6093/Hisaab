// Colour tokens. Every screen reads colours from here through useTheme();
// no screen or component writes a hex value directly.
//
// Light only: cool grey paper, white cards, ink outlines, aubergine actions and
// one lilac balance card per screen (60 / 30 / 10).
// Money colours are reserved for "you get back" (positive) and "you owe" (negative).

export const colors = {
  light: {
    bg: '#F4F4F8',
    structure: '#E8E7F0',
    highlight: '#D8CCFF',
    surface: '#FFFFFF',
    surfaceAlt: '#E8E7F0',
    border: '#17131F',
    primary: '#3D1A78',
    primaryPressed: '#2B1058',
    onPrimary: '#FFFFFF',
    text: '#17131F',
    textMuted: '#56536A',
    textFaint: '#65627A',
    positive: '#0A5C36',
    negative: '#A3161F',
    warning: '#8A3B00',
    danger: '#A3161F',
    dangerPressed: '#7F1018',
    onDanger: '#FFFFFF',
    info: '#3D1A78',
    bubbleMine: '#E4DCFF',
    bubbleOther: '#FFFFFF',
    overlay: 'rgba(23,19,31,0.5)',
    qrBg: '#FFFFFF',
    categories: {
      food: '#B4380B',
      travel: '#0F766E',
      stay: '#6D28D9',
      rent: '#3D1A78',
      utilities: '#8A3B00',
      groceries: '#0B6B2E',
      shopping: '#BE185D',
      fun: '#7C3AED',
      other: '#56536A',
    },
    avatarPalette: [
      '#CFE8E4',
      '#DCD3F7',
      '#F3D3E3',
      '#D3DDEE',
      '#D5E8D4',
      '#E9D5F2',
      '#F2DAD3',
      '#DAD9E6',
    ],
  },
} as const;

export type ThemeColors = (typeof colors)['light'];
