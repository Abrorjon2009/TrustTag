import React from 'react';
import {
  ActivityIndicator,
  StyleProp,
  StyleSheet,
  Text,
  TouchableOpacity,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { THEME } from '../../theme';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps {
  title: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: keyof typeof Ionicons.glyphMap;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const { colors, spacing, borderRadius } = THEME;

const VARIANTS: Record<ButtonVariant, { bg: string; fg: string; border: string }> = {
  primary: { bg: colors.primary, fg: colors.white, border: colors.primary },
  secondary: { bg: colors.primaryTint, fg: colors.primary, border: colors.primaryTint },
  ghost: { bg: 'transparent', fg: colors.textPrimary, border: colors.borderSubtle },
  danger: { bg: colors.alertRed, fg: colors.white, border: colors.alertRed },
};

const SIZES: Record<ButtonSize, { padV: number; padH: number; font: number; icon: number }> = {
  sm: { padV: spacing.xs + 2, padH: spacing.md, font: 12, icon: 14 },
  md: { padV: spacing.sm + 2, padH: spacing.lg + 2, font: 13, icon: 16 },
  lg: { padV: spacing.md + 2, padH: spacing.xl, font: 15, icon: 18 },
};

export function Button({
  title,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  loading = false,
  disabled = false,
  fullWidth = false,
  style,
  testID,
}: ButtonProps) {
  const v = VARIANTS[variant];
  const s = SIZES[size];
  const inactive = disabled || loading;

  return (
    <TouchableOpacity
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
      activeOpacity={0.8}
      disabled={inactive}
      onPress={onPress}
      style={[
        styles.base,
        {
          backgroundColor: v.bg,
          borderColor: v.border,
          paddingVertical: s.padV,
          paddingHorizontal: s.padH,
        },
        fullWidth && styles.fullWidth,
        inactive && styles.inactive,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={v.fg} />
      ) : (
        icon && <Ionicons name={icon} size={s.icon} color={v.fg} />
      )}
      <Text style={[styles.text, { color: v.fg, fontSize: s.font }]} numberOfLines={1}>
        {title}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm - 2,
    borderRadius: borderRadius.pill,
    borderWidth: 1,
  },
  fullWidth: { alignSelf: 'stretch' },
  inactive: { opacity: 0.55 },
  text: { fontWeight: '700' },
});
