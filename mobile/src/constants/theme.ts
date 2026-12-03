/**
 * SIARE design tokens for the mobile client.
 *
 * Source of truth: frontend/src/styles/tokens.css (H6 "Sorvo" neutral glass)
 * and frontend/src/app/globals.css. Values are the resolved default profile
 * (`transparency: 72`, `blur: 10`, `veil: 50` in frontend/src/lib/appearance.ts).
 * React Native has no `backdrop-filter`, so glass surfaces keep the exact Web
 * color/alpha and simply omit the blur. No invented compensating colors.
 */

import { Platform } from 'react-native';

/** `tokens.css:26-28,82-84` with the default veil (0). */
export const scene = {
  light: {
    start: 'rgba(244, 244, 244, 0.88)',
    middle: 'rgba(244, 244, 244, 0.72)',
    end: 'rgba(244, 244, 244, 0.42)',
  },
  dark: {
    start: 'rgba(12, 18, 24, 0.78)',
    middle: 'rgba(12, 18, 24, 0.64)',
    end: 'rgba(12, 18, 24, 0.40)',
  },
} as const;

/** `tokens.css:16-25,72-81` with `--appearance-opacity: .28`. */
export const glass = {
  light: {
    primary: 'rgba(255, 255, 255, 0.28)',
    secondary: 'rgba(255, 255, 255, 0.20)',
    navigation: 'rgba(255, 255, 255, 0.56)',
    form: 'rgba(255, 255, 255, 0.38)',
    reading: 'rgba(250, 251, 252, 0.91)',
    modal: 'rgba(248, 249, 250, 0.86)',
    reflection: 'rgba(255, 255, 255, 0.65)',
    glint: 'rgba(255, 255, 255, 0.22)',
    shadow: 'rgba(0, 0, 0, 0.22)',
  },
  dark: {
    primary: 'rgba(7, 9, 12, 0.28)',
    secondary: 'rgba(7, 9, 12, 0.20)',
    navigation: 'rgba(10, 13, 17, 0.56)',
    form: 'rgba(7, 9, 12, 0.36)',
    reading: 'rgba(18, 21, 25, 0.91)',
    modal: 'rgba(22, 25, 29, 0.86)',
    reflection: 'rgba(255, 255, 255, 0.12)',
    glint: 'rgba(255, 255, 255, 0.065)',
    shadow: 'rgba(0, 0, 0, 0.38)',
  },
} as const;

/**
 * Opaque bottom-bar surface. Web can rely on `backdrop-filter` over
 * `--glass-navigation`; native cannot. These are named derivations of existing
 * tokens, not new palette colors:
 *   light = palette.light.border `rgba(32,34,38,.23)` over canvas `#f0f1f2` = `#c0c1c3`
 *   dark  = glass.dark.navigation `rgba(10,13,17,.56)` over canvas `#15181c` = `#0f1216`
 * Alpha 1 keeps scrolled content from showing through.
 */
export const navigationSurface = {
  light: '#c0c1c3',
  dark: '#0f1216',
} as const;

/** `tokens.css:29-32,85-88`. */
export const pastel = {
  light: {
    rose: 'rgba(247, 213, 192, 0.42)',
    mint: 'rgba(211, 238, 224, 0.42)',
    cream: 'rgba(244, 231, 204, 0.42)',
    bluePastel: 'rgba(214, 229, 242, 0.42)',
  },
  dark: {
    rose: 'rgba(172, 113, 80, 0.18)',
    mint: 'rgba(94, 157, 127, 0.18)',
    cream: 'rgba(163, 143, 91, 0.18)',
    bluePastel: 'rgba(109, 139, 167, 0.18)',
  },
} as const;

/**
 * `globals.css:8`: `linear-gradient(100deg, ... start 3%, middle 48%, end 100%)`.
 * CSS centers the 100deg gradient line on the box and clamps the native points
 * to 0..1 (`expo-linear-gradient` LinearGradientPoint docs, SDK 58), giving
 * y = .4118 at x = 0 and y = .5882 at x = 1 with the same .1763 slope.
 */
export const sceneGradient: {
  locations: [number, number, number];
  start: [number, number];
  end: [number, number];
} = {
  locations: [0.03, 0.48, 1],
  start: [0, 0.4118],
  end: [1, 0.5882],
};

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
  hover: string;
  selected: string;
  brand: string;
  brandHover: string;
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
  surface: glass.light.reading,
  surfaceRaised: 'rgba(255, 255, 255, 0.48)',
  surfaceReading: glass.light.reading,
  text: '#202124',
  muted: '#34383d',
  faint: '#555b63',
  link: '#642908',
  border: 'rgba(32, 34, 38, 0.23)',
  control: '#72757a',
  hover: 'rgba(0, 0, 0, 0.055)',
  selected: 'rgba(245, 129, 54, 0.16)',
  brand: '#f58136',
  brandHover: '#ff954f',
  onBrand: '#202020',
  focus: '#642908',
  success: '#28513b',
  successBg: 'rgba(235, 248, 240, 0.93)',
  info: '#34465c',
  infoBg: 'rgba(237, 244, 251, 0.93)',
  warning: '#70400d',
  warningBg: 'rgba(255, 245, 224, 0.93)',
  danger: '#902d39',
  dangerBg: 'rgba(255, 238, 240, 0.93)',
};

const dark: Palette = {
  canvas: '#15181c',
  surface: glass.dark.reading,
  surfaceRaised: 'rgba(255, 255, 255, 0.09)',
  surfaceReading: glass.dark.reading,
  text: '#f5f5f5',
  muted: '#e1e3e6',
  faint: '#c4c8ce',
  link: '#ffc393',
  border: 'rgba(255, 255, 255, 0.22)',
  control: '#93979f',
  hover: 'rgba(255, 255, 255, 0.08)',
  selected: 'rgba(245, 129, 54, 0.18)',
  brand: '#f58136',
  brandHover: '#ff954f',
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

/** Legacy aliases kept so the generated `ThemedText`/`ThemedView` keep working. */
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
  sans: 'Urbanist_400Regular',
  serif: 'Urbanist_700Bold',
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
