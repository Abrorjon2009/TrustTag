import React from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { THEME } from '../../theme';

export type BadgeTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'vip';

interface BadgeProps {
  label: string;
  tone?: BadgeTone;
  icon?: keyof typeof Ionicons.glyphMap;
  style?: StyleProp<ViewStyle>;
}

const { colors, spacing, borderRadius, typography } = THEME;

const TONES: Record<BadgeTone, { bg: string; fg: string }> = {
  neutral: { bg: colors.borderSubtle, fg: colors.textSecondary },
  info: { bg: colors.stage3BlueBg, fg: colors.stage3Blue },
  success: { bg: colors.safeGreenLight, fg: colors.safeGreenDark },
  warning: { bg: colors.stage3YellowBg, fg: colors.stage3Yellow },
  danger: { bg: colors.stage4RedBg, fg: colors.stage4Red },
  vip: { bg: colors.vipGoldLight, fg: colors.vipGold },
};

export function Badge({ label, tone = 'neutral', icon, style }: BadgeProps) {
  const t = TONES[tone];
  return (
    <View style={[styles.badge, { backgroundColor: t.bg }, style]}>
      {icon ? <Ionicons name={icon} size={12} color={t.fg} /> : null}
      <Text style={[styles.text, { color: t.fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs + 1,
    borderRadius: borderRadius.pill,
  },
  text: { ...typography.small, fontWeight: '700' },
});
