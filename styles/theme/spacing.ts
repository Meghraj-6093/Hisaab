// Spacing follows an 8pt grid. xs (4) is the half step used for tight pairs.
export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 16,
  xl: 24,
  xxl: 24,
  xxxl: 32,
  xxxxl: 40,
} as const;

export const radius = {
  input: 10,
  card: 16,
  button: 14,
  bubble: 18,
  bubbleTail: 4,
  sheet: 24,
  full: 9999,
} as const;

export const motion = {
  // Press feedback: quick and slightly springy.
  pressScale: 0.97,
  pressIn: 90,
  pressOut: 160,
  // Entrance for lists, toasts and sheets.
  enter: 260,
  stagger: 45,
} as const;
