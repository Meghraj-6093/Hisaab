// The dark design is flat: depth comes from surface colour, not shadows.
// Only the floating tab bar and toasts lift off the page.
export const shadows = {
  small: { boxShadow: '0px 0px 0px transparent' },
  card: { boxShadow: '0px 0px 0px transparent' },
  floating: { boxShadow: '0px 10px 30px rgba(0,0,0,0.45)' },
  sheet: { boxShadow: '0px -10px 40px rgba(0,0,0,0.45)' },
  none: { boxShadow: '0px 0px 0px transparent' },
} as const;
