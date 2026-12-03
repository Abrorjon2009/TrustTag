/**
 * Legacy theme, kept only so screens that haven't been redesigned yet still compile.
 * Phase 5.1 remapped every value onto the new palette (src/design/tokens.ts), so the
 * old blue look is gone. New code must use `useTheme()` / `src/design` instead.
 * This file is removed in phase 5.14.
 */
import { palettes } from './design/tokens';

const p = palettes.light;

/** Soft tints for status backgrounds (warm, never blue). */
const tint = {
  neutral: '#EDE9E3',
  success: '#E3F0E8',
  saffron: '#FBEFD6',
  danger: '#F6E1DF',
};

const noShadow = {
  shadowColor: p.ink,
  shadowOffset: { width: 0, height: 0 },
  shadowOpacity: 0,
  shadowRadius: 0,
  elevation: 0,
};

export const THEME = {
  colors: {
    // Former blue primary → ink.
    primary: p.ink,
    primaryDark: p.ink,
    primaryLight: p.ink,
    primaryTint: tint.neutral,

    brandNavy: p.ink,
    brandNavyDark: p.ink,
    brandGreen: p.success,
    brandGreenLight: tint.success,

    darkBlue: p.ink,
    darkBlueLight: p.ink,
    darkBlueTint: tint.neutral,

    black: p.ink,
    white: '#FFFFFF',

    // Status
    success: p.success,
    safeGreen: p.success,
    safeGreenLight: tint.success,
    safeGreenDark: p.success,
    info: p.muted,
    infoLight: tint.neutral,
    alertRed: p.danger,
    alertRedLight: tint.danger,
    vipGold: p.saffron,
    vipGoldLight: tint.saffron,

    // Surfaces
    background: p.paper,
    canvasBg: p.paper,
    card: p.surface,
    surface: p.surface,
    surfaceElevated: p.surface,

    // Text + borders
    textPrimary: p.ink,
    textDark: p.ink,
    textSecondary: p.muted,
    textMuted: p.muted,
    borderSubtle: p.line,
    borderMedium: p.lineStrong,

    // Trade stage banners
    stage1Gray: p.muted,
    stage1GrayBg: tint.neutral,
    stage2Green: p.ink,
    stage2GreenBg: tint.neutral,
    stage3Blue: p.ink,
    stage3BlueBg: tint.neutral,
    stage3Yellow: '#8A5A00',
    stage3YellowBg: tint.saffron,
    stage4Red: p.danger,
    stage4RedBg: tint.danger,
  },
  typography: {
    heading1: { fontSize: 22, fontWeight: '700' as const },
    heading2: { fontSize: 16, fontWeight: '600' as const },
    body: { fontSize: 14, fontWeight: '400' as const },
    caption: { fontSize: 12, fontWeight: '400' as const },
    title: { fontSize: 18, fontWeight: '800' as const },
    label: { fontSize: 13, fontWeight: '700' as const },
    small: { fontSize: 11, fontWeight: '500' as const },
  },
  /** 4-pt spacing scale for padding, margins and gaps. */
  spacing: {
    xxs: 2,
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 24,
    xxl: 32,
  },
  borderRadius: {
    xs: 6,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 20,
    xxl: 24,
    pill: 9999,
  },
  // The new design has no shadows: borders separate surfaces. Keys kept for old call sites.
  shadows: {
    card: noShadow,
    hover: noShadow,
    float: noShadow,
  },
};
