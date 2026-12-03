import React from 'react';
import { Pressable, StyleProp, StyleSheet, ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { Icon, IconName, useTheme } from '../../design';
import { Text } from './Text';
import { usePress } from './usePress';

export interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
}

/** 40px filter/category chip; selected = ink fill. Keeps a 48dp touch target via hitSlop. */
export function Chip({ label, selected = false, onPress, icon, style }: ChipProps) {
  const { colors, radii, space } = useTheme();
  const press = usePress({ haptic: false });
  const fg = selected ? colors.onInk : colors.ink;
  return (
    <Animated.View style={[press.animatedStyle, style]}>
      <Pressable
        onPress={onPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        hitSlop={4}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        style={[
          styles.base,
          {
            borderRadius: radii.pill,
            paddingHorizontal: space.lg,
            gap: space.xs + 2,
            backgroundColor: selected ? colors.ink : colors.surface,
            borderColor: selected ? colors.ink : colors.lineStrong,
          },
        ]}
      >
        {icon ? <Icon name={icon} size={16} color={fg} /> : null}
        <Text variant="label" style={{ color: fg }} numberOfLines={1}>
          {label}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: { height: 40, flexDirection: 'row', alignItems: 'center', borderWidth: 1 },
});
