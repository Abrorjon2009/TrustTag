import React from 'react';
import { ActivityIndicator, Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { Icon, IconName, useTheme } from '../../design';
import { Text } from './Text';
import { usePress } from './usePress';

/**
 * primary = saffron (at most one per screen), secondary = ink, quiet = text on
 * transparent, danger = a text-only danger link for destructive actions.
 */
export type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger';
export type ButtonSize = 'md' | 'sm';

export interface ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  testID?: string;
}

const HEIGHT: Record<ButtonSize, number> = { md: 48, sm: 40 };

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  loading = false,
  disabled = false,
  fullWidth = false,
  style,
  accessibilityLabel,
  testID,
}: ButtonProps) {
  const { colors, radii, space } = useTheme();
  const inactive = disabled || loading;
  const press = usePress({ disabled: inactive });

  const palette = {
    primary: { bg: colors.saffron, fg: colors.onSaffron },
    secondary: { bg: colors.ink, fg: colors.onInk },
    quiet: { bg: 'transparent', fg: colors.ink },
    danger: { bg: 'transparent', fg: colors.danger },
  }[variant];

  // sm buttons are 40dp tall but keep a 48dp touch target.
  const hitSlop = size === 'sm' ? 4 : undefined;
  const textVariant = size === 'sm' ? 'label' : 'bodyStrong';

  return (
    <Animated.View style={[fullWidth ? styles.full : styles.auto, press.animatedStyle, style]}>
      <Pressable
        onPress={onPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        disabled={inactive}
        hitSlop={hitSlop}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled: inactive, busy: loading }}
        testID={testID}
        style={[
          styles.base,
          {
            height: HEIGHT[size],
            paddingHorizontal: variant === 'danger' || variant === 'quiet' ? space.md : space.xl,
            borderRadius: radii.md,
            backgroundColor: palette.bg,
            opacity: disabled && !loading ? 0.45 : 1,
          },
        ]}
      >
        {/* While loading, the label stays in place (invisible) so the width never jumps. */}
        <View style={[styles.content, { gap: space.sm, opacity: loading ? 0 : 1 }]}>
          {icon ? <Icon name={icon} size={size === 'sm' ? 18 : 20} color={palette.fg} /> : null}
          <Text variant={textVariant} style={{ color: palette.fg }} numberOfLines={1}>
            {label}
          </Text>
        </View>
        {loading ? (
          <View style={styles.spinner} pointerEvents="none">
            <ActivityIndicator size="small" color={palette.fg} />
          </View>
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  auto: { alignSelf: 'flex-start' },
  full: { alignSelf: 'stretch' },
  base: { alignItems: 'center', justifyContent: 'center' },
  content: { flexDirection: 'row', alignItems: 'center' },
  spinner: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
});
