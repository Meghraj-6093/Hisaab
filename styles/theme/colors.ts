// Colour tokens. Every screen reads colours from here through useTheme();
// no screen or component writes a hex value directly.
//
// Dark only: near-black screens and white actions. The colour comes from rooms,
// people and money. History sits on a white sheet.
// Green and red are reserved for "you get back" and "you owe".

export const colors = {
  dark: {
    bg: '#0D0D10',
    structure: '#0D0D10',
    highlight: '#23232B',
    surface: '#19191E',
    surfaceAlt: '#26262E',
    border: '#2C2C35',
    primary: '#FFFFFF',
    primaryPressed: '#D9D9DF',
    onPrimary: '#0D0D10',
    text: '#FFFFFF',
    textMuted: '#A4A4AE',
    textFaint: '#8D8D97',
    positive: '#3DF58A',
    negative: '#FF7A70',
    warning: '#FFB45C',
    danger: '#FF7A70',
    dangerPressed: '#E85C52',
    onDanger: '#1F0402',
    info: '#8FC9FF',
    bubbleMine: '#3A2E66',
    bubbleOther: '#1C1C22',
    overlay: 'rgba(0,0,0,0.7)',
    qrBg: '#FFFFFF',
    /** White sheet that holds history. */
    sheet: '#FFFFFF',
    sheetPressed: '#F1F1F4',
    onSheet: '#111114',
    onSheetMuted: '#63636D',
    sheetLine: '#E8E8ED',
    /** Text on any of the bright room or avatar colours. */
    onBright: '#0D0D10',
    categories: {
      food: '#FF9466',
      travel: '#3DDBC8',
      stay: '#B79CFF',
      rent: '#8FC9FF',
      utilities: '#FFC24D',
      groceries: '#6BE58A',
      shopping: '#FF85BE',
      fun: '#D59BFF',
      other: '#A4A4AE',
    },
    /** One per room, picked from its id. Text on top is the matching ink. */
    roomPalette: [
      { bg: '#FFE83D', ink: '#2B2600' },
      { bg: '#35F5B8', ink: '#04342A' },
      { bg: '#4DB5FF', ink: '#04233D' },
      { bg: '#FF8A7A', ink: '#3D0A05' },
      { bg: '#C4B2FF', ink: '#1D0F4D' },
      { bg: '#FFA94D', ink: '#3A1D00' },
    ],
    avatarPalette: [
      '#FFE83D',
      '#35F5B8',
      '#4DB5FF',
      '#FF8A7A',
      '#C4B2FF',
      '#FFA94D',
      '#C8FF3D',
      '#FF9BD0',
    ],
  },
} as const;

export type ThemeColors = (typeof colors)['dark'];

function hash(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h;
}

/** The same id always gets the same entry. */
export function pickById<T>(id: string, list: readonly T[]): T {
  return list[hash(id) % list.length];
}
