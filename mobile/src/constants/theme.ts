/**
 * SIARE design tokens for the mobile client.
 *
 * Source of truth: frontend/src/styles/tokens.css (H6 "Sorvo" neutral glass).
 * Deliberate deviation: React Native has no `backdrop-filter`, so the glass
 * surfaces use the opaque fallback the web already ships for browsers without
 * backdrop-filter support (tokens.css `--glass-fallback`). No fake blur.
 */

import { Platform } from 'react-native';

export type Palette = {
  canvas: string;
  surface: string;
  surfaceRaised: string;
  surfaceReading: string;
  text: string;
  muted: string;
  faint: string;
  link: string;
  border: string;
  control: string;
  selected: string;
  brand: string;
  onBrand: string;
  focus: string;
  success: string;
  successBg: string;
  info: string;
  infoBg: string;
  warning: string;
  warningBg: string;
  danger: string;
  dangerBg: string;
};

const light: Palette = {
  canvas: '#f0f1f2',
  surface: 'rgba(242, 243, 244, 0.97)',
  surfaceRaised: 'rgba(255, 255, 255, 0.86)',
  surfaceReading: 'rgba(250, 251, 252, 0.97)',
  text: '#202124',
  muted: '#34383d',
  faint: '#555b63',
  link: '#642908',
  border: 'rgba(32, 34, 38, 0.23)',
  control: '#72757a',
  selected: 'rgba(245, 129, 54, 0.16)',
  brand: '#f58136',
  onBrand: '#202020',
  focus: '#642908',
  success: '#28513b',
  successBg: '#ebf8f0',
  info: '#34465c',
  infoBg: '#edf4fb',
  warning: '#70400d',
  warningBg: '#fff5e0',
  danger: '#902d39',
  dangerBg: '#ffeef0',
};

const dark: Palette = {
  canvas: '#15181c',
  surface: 'rgba(23, 25, 29, 0.97)',
  surfaceRaised: 'rgba(255, 255, 255, 0.09)',
  surfaceReading: 'rgba(18, 21, 25, 0.97)',
  text: '#f5f5f5',
  muted: '#e1e3e6',
  faint: '#c4c8ce',
  link: '#ffc393',
  border: 'rgba(255, 255, 255, 0.22)',
  control: '#93979f',
  selected: 'rgba(245, 129, 54, 0.18)',
  brand: '#f58136',
  onBrand: '#202020',
  focus: '#ffc393',
  success: '#c4edd5',
  successBg: 'rgba(21, 48, 34, 0.93)',
  info: '#d4e4f8',
  infoBg: 'rgba(25, 38, 55, 0.93)',
  warning: '#f6d7aa',
  warningBg: 'rgba(49, 37, 18, 0.93)',
  danger: '#ffbdc6',
  dangerBg: 'rgba(60, 20, 28, 0.93)',
};

export const palette = { light, dark } as const;

/**
 * Legacy aliases kept so the generated `ThemedText`/`ThemedView` keep working.
 * `backgroundElement` maps to the panel surface and `textSecondary` to `muted`.
 */
export const Colors = {
  light: {
    ...light,
    background: light.canvas,
    backgroundElement: light.surface,
    backgroundSelected: light.selected,
    textSecondary: light.muted,
  },
  dark: {
    ...dark,
    background: dark.canvas,
    backgroundElement: dark.surface,
    backgroundSelected: dark.selected,
    textSecondary: dark.muted,
  },
} as const;

export type ThemeColor = keyof (typeof Colors)['light'];

/** 4px scale from tokens.css: --space-1 … --space-12. */
export const space = {
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
} as const;

export const radius = {
  sm: 8,
  control: 12,
  panel: 22,
  rail: 28,
} as const;

/** tokens.css `--target: 44px` — minimum touch target in dp. */
export const target = 44;

export const duration = {
  fast: 140,
  normal: 220,
} as const;

export const Fonts = {
  regular: 'Urbanist_400Regular',
  medium: 'Urbanist_500Medium',
  semibold: 'Urbanist_600SemiBold',
  bold: 'Urbanist_700Bold',
  /** The generated ThemedText uses `Fonts.mono` for the `code` variant. */
  mono: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
} as const;

export const typeScale = {
  title: { fontSize: 30, lineHeight: 36, fontFamily: Fonts.bold },
  heading: { fontSize: 22, lineHeight: 28, fontFamily: Fonts.semibold },
  body: { fontSize: 16, lineHeight: 24, fontFamily: Fonts.regular },
  bodyStrong: { fontSize: 16, lineHeight: 24, fontFamily: Fonts.semibold },
  small: { fontSize: 14, lineHeight: 20, fontFamily: Fonts.regular },
  caption: { fontSize: 12, lineHeight: 16, fontFamily: Fonts.regular },
} as const;

export const MaxContentWidth = 720;
