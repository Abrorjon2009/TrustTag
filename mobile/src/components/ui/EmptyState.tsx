import React from 'react';
import { ActivityIndicator, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Icon, IconName, useTheme } from '../../design';
import { useTranslation } from '../../locales/i18n';
import { Button } from './Button';
import { Text } from './Text';

interface EmptyStateProps {
  /** Shows a spinner instead of the message. */
  loading?: boolean;
  icon?: IconName;
  title?: string;
  message?: string;
  actionLabel?: string;
  actionIcon?: IconName;
  onAction?: () => void;
  style?: StyleProp<ViewStyle>;
}

/** One line of text and at most one action. No illustrations. */
export function EmptyState({ loading, icon, title, message, actionLabel, actionIcon, onAction, style }: EmptyStateProps) {
  const { colors, space } = useTheme();
  const { t } = useTranslation();

  if (loading) {
    return (
      <View style={[styles.root, { padding: space.xxxl, gap: space.md }, style]}>
        <ActivityIndicator color={colors.ink} accessibilityLabel={t.uiLoading} />
        {message ? (
          <Text variant="small" tone="muted" align="center">
            {message}
          </Text>
        ) : null}
      </View>
    );
  }

  return (
    <View style={[styles.root, { padding: space.xxxl, gap: space.sm }, style]}>
      {icon ? <Icon name={icon} size={28} color={colors.muted} /> : null}
      {title ? (
        <Text variant="heading" align="center">
          {title}
        </Text>
      ) : null}
      {message ? (
        <Text variant="body" tone="muted" align="center">
          {message}
        </Text>
      ) : null}
      {actionLabel && onAction ? (
        <Button
          label={actionLabel}
          icon={actionIcon}
          variant="secondary"
          onPress={onAction}
          style={{ marginTop: space.md }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
