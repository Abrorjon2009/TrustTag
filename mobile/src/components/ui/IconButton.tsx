import React from 'react';
import { Pressable, StyleProp, StyleSheet, ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { Icon, IconName, useTheme } from '../../design';
import { usePress } from './usePress';

export interface IconButtonProps {
  icon: IconName;
  /** Required: an icon-only button has no visible label. */
  accessibilityLabel: string;
  onPress?: () => void;
  /** plain = transparent; filled = surface with a hairline border. */
  variant?: 'plain' | 'filled';
  color?: string;
  iconSize?: number;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** A 48dp square touch target around a single icon. */
export function IconButton({
  icon,
  accessibilityLabel,
  onPress,
  variant = 'plain',
  color,
  iconSize = 24,
  disabled = false,
  style,
  testID,
}: IconButtonProps) {
  const { colors, touchTarget } = useTheme();
  const press = usePress({ disabled });
  return (
    <Animated.View style={[press.animatedStyle, style]}>
      <Pressable
        onPress={onPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ disabled }}
        testID={testID}
        style={[
          styles.base,
          { width: touchTarget, height: touchTarget, borderRadius: touchTarget / 2, opacity: disabled ? 0.45 : 1 },
          variant === 'filled' && { backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.lineStrong },
        ]}
      >
        <Icon name={icon} size={iconSize} color={color ?? colors.ink} />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center' },
});
