import { useCallback } from 'react';
import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { motion } from '../../design';

/**
 * Press feedback shared by every tappable primitive: scale to 0.97 while held,
 * plus a light haptic on native. Instant (no scale) under reduced motion.
 */
export function usePress({ haptic = true, disabled = false }: { haptic?: boolean; disabled?: boolean } = {}) {
  const reduced = motion.useReducedMotion();
  const scale = useSharedValue(1);

  const onPressIn = useCallback(() => {
    if (disabled) return;
    if (!reduced) scale.value = withTiming(motion.pressScale, { duration: motion.duration.fast, easing: motion.easing });
    if (haptic && Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }, [disabled, haptic, reduced, scale]);

  const onPressOut = useCallback(() => {
    if (!reduced) scale.value = withTiming(1, { duration: motion.duration.fast, easing: motion.easing });
  }, [reduced, scale]);

  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return { onPressIn, onPressOut, animatedStyle };
}
