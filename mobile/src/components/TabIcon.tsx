import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Icon, IconName, motion, useTheme } from '../design';
import { Badge } from './ui';

export type TabMark = 'none' | 'action' | 'held';

interface TabIconProps {
  name: IconName;
  focused: boolean;
  /** Numeric badge (unread messages). Wins over `mark`. */
  count?: number;
  /** Saffron ring = a trade waits on me; plum dot = money on hold. */
  mark?: TabMark;
}

/** Tab glyph: the active one grows from 0.9 and gets a heavier stroke. */
export function TabIcon({ name, focused, count = 0, mark = 'none' }: TabIconProps) {
  const { colors } = useTheme();
  const reduced = motion.useReducedMotion();
  const scale = useSharedValue(focused ? 1 : 0.9);

  useEffect(() => {
    const target = focused ? 1 : 0.9;
    scale.value = reduced ? target : withTiming(target, { duration: motion.duration.base, easing: motion.easing });
  }, [focused, reduced, scale]);

  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <View style={styles.iconWrap}>
      <Animated.View style={animated}>
        <Icon name={name} size={24} color={focused ? colors.ink : colors.muted} strokeWidth={focused ? 2 : 1.6} />
      </Animated.View>
      {count > 0 ? (
        <Badge count={count} max={9} style={styles.badge} />
      ) : mark === 'action' ? (
        <View
          style={[styles.dot, styles.ring, { borderColor: colors.saffron, backgroundColor: colors.surface }]}
        />
      ) : mark === 'held' ? (
        <View style={[styles.dot, { backgroundColor: colors.plum }]} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  iconWrap: { width: 32, height: 28, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: -4, right: -6 },
  dot: { position: 'absolute', top: 0, right: 0, width: 9, height: 9, borderRadius: 5 },
  ring: { borderWidth: 2 },
});
