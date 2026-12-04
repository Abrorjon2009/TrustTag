// TrustTag design tokens (phase 5). docs/phase5-plan.md "Design system" is the
// contract; change values there first. Screens read these through useTheme().
import type { TextStyle } from 'react-native';

export type ColorScheme = 'light' | 'dark';

export interface Palette {
  paper: string;
  surface: string;
  line: string;
  lineStrong: string;
  ink: string;
  muted: string;
  /** Only where money is held: escrow panel, held balance. */
  plum: string;
  plumSoft: string;
  plumTrack: string;
  /** One primary action per screen; text on it uses onSaffron. */
  saffron: string;
  onSaffron: string;
  success: string;
  danger: string;
  bubbleOut: string;
  /** Text/icons on ink-filled controls (selected chip, send button). */
  onInk: string;
  /** Text on the plum escrow panel (light in both modes). */
  onPlum: string;
  /** Web-only backdrop behind the centred phone frame. */
  backdrop: string;
}

export const palettes: Record<ColorScheme, Palette> = {
  light: {
    paper: '#F4F2EE',
    surface: '#FFFFFF',
    line: '#E2DDD6',
    lineStrong: '#D6D0C8',
    ink: '#1C1917',
    muted: '#5E5852',
    plum: '#3B1E3F',
    plumSoft: '#DCC9DE',
    plumTrack: '#8E7591',
    saffron: '#F2B33D',
    onSaffron: '#1C1914',
    success: '#1E7A46',
    danger: '#B3261E',
    bubbleOut: '#E9E4DC',
    onInk: '#F4F2EE',
    onPlum: '#F4F2EE',
    backdrop: '#E2DDD6',
  },
  dark: {
    paper: '#141113',
    surface: '#1E1A1D',
    line: '#3A3338',
    lineStrong: '#4A4247',
    ink: '#F3EFEA',
    muted: '#A89F98',
    plum: '#5A3460',
    plumSoft: '#DCC9DE',
    plumTrack: '#8E7591',
    saffron: '#F2B33D',
    onSaffron: '#1C1914',
    success: '#4CC07F',
    danger: '#F07A6E',
    bubbleOut: '#2C2629',
    onInk: '#141113',
    onPlum: '#F4F2EE',
    backdrop: '#0C0A0B',
  },
};

/**
 * Font family names as registered by useFonts in src/app/_layout.tsx.
 * Each weight is its own family, so never set fontWeight next to these
 * (Android would fall back to the system font).
 */
export const fonts = {
  body: 'GolosText_400Regular',
  bodyMedium: 'GolosText_500Medium',
  bodySemiBold: 'GolosText_600SemiBold',
  bodyBold: 'GolosText_700Bold',
  display: 'Piazzolla_400Regular',
  displaySemiBold: 'Piazzolla_600SemiBold',
  displayBold: 'Piazzolla_700Bold',
} as const;

const numeric: TextStyle['fontVariant'] = ['tabular-nums', 'lining-nums'];

/** Text styles without colour; pair with a palette colour at the call site. */
export const type = {
  wordmark: { fontFamily: fonts.displayBold, fontSize: 24, lineHeight: 30 },
  title: { fontFamily: fonts.displayBold, fontSize: 28, lineHeight: 34 },
  money: { fontFamily: fonts.displaySemiBold, fontSize: 40, lineHeight: 44, fontVariant: numeric },
  moneyUnit: { fontFamily: fonts.display, fontSize: 22, lineHeight: 28 },
  heading: { fontFamily: fonts.bodySemiBold, fontSize: 18, lineHeight: 24 },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 24 },
  bodyStrong: { fontFamily: fonts.bodySemiBold, fontSize: 16, lineHeight: 24 },
  price: { fontFamily: fonts.bodyBold, fontSize: 17, lineHeight: 22, fontVariant: numeric },
  label: { fontFamily: fonts.bodyMedium, fontSize: 14, lineHeight: 20 },
  small: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18 },
  tab: { fontFamily: fonts.bodyMedium, fontSize: 11, lineHeight: 14 },
} satisfies Record<string, TextStyle>;

export type TypeStyle = keyof typeof type;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 } as const;

export const radii = { sm: 8, md: 12, lg: 16, xl: 22, pill: 999 } as const;

/** Minimum touch target (dp). */
export const touchTarget = 48;
