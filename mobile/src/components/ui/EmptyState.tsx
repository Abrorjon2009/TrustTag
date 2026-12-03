import React from 'react';
import { ActivityIndicator, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { THEME } from '../../theme';
import { Button } from './Button';

interface EmptyStateProps {
  /** Omit with `loading` to show a spinner instead of an icon. */
  icon?: keyof typeof Ionicons.glyphMap;
  title?: string;
  message?: string;
  actionLabel?: string;
  actionIcon?: keyof typeof Ionicons.glyphMap;
  onAction?: () => void;
  loading?: boolean;
  /** Tints the icon red, for error states. */
  error?: boolean;
  style?: StyleProp<ViewStyle>;
}

const { colors, spacing, typography } = THEME;

export function EmptyState({
  icon,
  title,
  message,
  actionLabel,
  actionIcon,
  onAction,
  loading = false,
  error = false,
  style,
}: EmptyStateProps) {
  return (
    <View style={[styles.container, style]}>
      {loading ? (
        <ActivityIndicator size="large" color={colors.primary} />
      ) : icon ? (
        <Ionicons name={icon} size={54} color={error ? colors.alertRed : colors.textMuted} />
      ) : null}
      {title ? <Text style={styles.title}>{title}</Text> : null}
      {message ? <Text style={styles.message}>{message}</Text> : null}
      {actionLabel && onAction ? (
        <Button title={actionLabel} icon={actionIcon} onPress={onAction} style={styles.action} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl + spacing.lg,
    gap: spacing.sm + 2,
  },
  title: { ...typography.heading2, fontWeight: '800', color: colors.textPrimary, textAlign: 'center' },
  message: {
    ...typography.caption,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
  },
  action: { marginTop: spacing.md },
});
