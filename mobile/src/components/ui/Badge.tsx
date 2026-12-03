import React, { useEffect, useRef } from 'react';
import { StyleProp, StyleSheet, Text as RNText, ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { fonts, motion, useTheme } from '../../design';

export interface BadgeProps {
  /** Unread count. 0 or undefined hides the badge (unless `dot`). */
  count?: number;
  /** A plain dot with no number. */
  dot?: boolean;
  /** Counts above this show as "max+". */
  max?: number;
  style?: StyleProp<ViewStyle>;
}

/** Danger-filled unread badge. Pops 1 → 1.15 → 1 when the count goes up; nothing when it goes down. */
export function Badge({ count = 0, dot = false, max = 99, style }: BadgeProps) {
  const { colors } = useTheme();
  const reduced = motion.useReducedMotion();
  const scale = useSharedValue(1);
  const prev = useRef(count);

  useEffect(() => {
    if (count > prev.current && !reduced) {
      scale.value = withSequence(
        withTiming(1.15, { duration: motion.duration.fast, easing: motion.easing }),
        withTiming(1, { duration: motion.duration.fast, easing: motion.easing }),
      );
    }
    prev.current = count;
  }, [count, reduced, scale]);

  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  if (!dot && count <= 0) return null;

  if (dot) {
    return <Animated.View style={[styles.dot, { backgroundColor: colors.danger }, animatedStyle, style]} />;
  }

  return (
    <Animated.View
      style={[styles.pill, { backgroundColor: colors.danger }, animatedStyle, style]}
      accessibilityLabel={String(count)}
    >
      <RNText style={styles.text}>{count > max ? `${max}+` : count}</RNText>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  pill: { minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  text: { color: '#FFFFFF', fontFamily: fonts.bodyBold, fontSize: 11, lineHeight: 14, fontVariant: ['tabular-nums'] },
});
