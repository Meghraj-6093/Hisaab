// Neobrutalist depth: a solid ink block offset down and right, no blur.
// boxShadow works on iOS, Android and web with the New Architecture.
const INK = '#17131F';

export const shadows = {
  small: { boxShadow: `2px 2px 0px ${INK}` },
  card: { boxShadow: `4px 4px 0px ${INK}` },
  floating: { boxShadow: `5px 5px 0px ${INK}` },
  sheet: { boxShadow: `0px -5px 0px ${INK}` },
  none: { boxShadow: `0px 0px 0px ${INK}` },
} as const;
