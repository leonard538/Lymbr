// Design tokens (design.md section 3). Components read only from here.

export const palettes = {
  light: {
    bg: '#F4F2ED',
    surface: '#FBFAF7',
    ink: '#171714',
    ink2: '#55534D',
    ink3: '#8A877F',
    rule: '#DAD6CC',
    ruleStrong: '#B9B4A8',
    accent: '#D9541E',
    accentInk: '#FFFFFF',
    accentWash: '#F7E3D8',
    warn: '#9A6B12',
    danger: '#A42A20',
  },
  dark: {
    bg: '#121210',
    surface: '#1B1B18',
    ink: '#ECE8DF',
    ink2: '#A8A499',
    ink3: '#75726A',
    rule: '#2E2D29',
    ruleStrong: '#45433D',
    accent: '#F06A2E',
    accentInk: '#121210',
    accentWash: '#3A2217',
    warn: '#D9A441',
    danger: '#E0675C',
  },
} as const;

/** Muscle heatmap ramp, steps 0–4 (design.md 3.1). */
export const heat = {
  light: ['#E4E0D6', '#F2C9B2', '#E99A72', '#D9541E', '#8F3110'],
  dark: ['#2A2925', '#4A2A1B', '#7A3A1E', '#C95424', '#F28A5A'],
} as const;

export type Palette = { [K in keyof (typeof palettes)['light']]: string };

/**
 * Archivo ships here at normal width only; design.md asks for Archivo
 * Condensed on headings (open design item: bundle the condensed cut).
 */
export const fonts = {
  regular: 'Archivo_400Regular',
  semibold: 'Archivo_600SemiBold',
  bold: 'Archivo_700Bold',
  mono: 'IBMPlexMono_400Regular',
  monoMedium: 'IBMPlexMono_500Medium',
} as const;

export const type = {
  display: { fontFamily: fonts.bold, fontSize: 40, lineHeight: 44 },
  h1: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 32 },
  h2: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 24 },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 22 },
  bodyStrong: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22 },
  small: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  label: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.72,
    textTransform: 'uppercase',
  },
  numL: { fontFamily: fonts.monoMedium, fontSize: 24, lineHeight: 28 },
  numM: { fontFamily: fonts.mono, fontSize: 16, lineHeight: 20 },
  numS: { fontFamily: fonts.mono, fontSize: 13, lineHeight: 16 },
} as const;

export type TypeToken = keyof typeof type;

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32, xxxl: 48 } as const;
export const gutter = 16;

/** Only three radii exist (design.md 3.4). */
export const radius = { sm: 4, md: 6, lg: 8 } as const;

export const motion = { press: 120, sheet: 200 } as const;
