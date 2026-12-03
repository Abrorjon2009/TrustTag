import React, { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { motion, useTheme } from '../../design';
import { useTranslation } from '../../locales/i18n';
import { IconButton } from './IconButton';
import { Text } from './Text';

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  /** Allow swipe-down and backdrop tap to close (default true). */
  dismissible?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
}

const OFFSCREEN = 800;
const DISMISS_DISTANCE = 120;
const DISMISS_VELOCITY = 900;

/**
 * Bottom sheet: backdrop fades, panel springs up, swipe down or tap the
 * backdrop to close. Stays mounted while the exit animation runs.
 */
export function Sheet({ visible, onClose, title, children, dismissible = true, contentStyle }: SheetProps) {
  const { colors, radii, space } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const reduced = motion.useReducedMotion();
  const [mounted, setMounted] = useState(visible);
  const translateY = useSharedValue(OFFSCREEN);
  const backdrop = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      if (reduced) {
        translateY.value = 0;
        backdrop.value = 1;
      } else {
        translateY.value = withSpring(0, motion.spring);
        backdrop.value = withTiming(1, { duration: motion.duration.base, easing: motion.easing });
      }
    } else if (mounted) {
      const unmount = () => setMounted(false);
      if (reduced) {
        translateY.value = OFFSCREEN;
        backdrop.value = 0;
        unmount();
      } else {
        backdrop.value = withTiming(0, { duration: motion.duration.base, easing: motion.easing });
        translateY.value = withTiming(OFFSCREEN, { duration: motion.duration.base, easing: motion.easing }, (done) => {
          if (done) scheduleOnRN(unmount);
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, reduced]);

  const pan = usePanGesture({
    enabled: dismissible,
    activeOffsetY: 8,
    failOffsetX: [-16, 16],
    onUpdate: (e) => {
      'worklet';
      translateY.value = Math.max(0, e.translationY);
    },
    onDeactivate: (e) => {
      'worklet';
      if (!e.canceled && (e.translationY > DISMISS_DISTANCE || e.velocityY > DISMISS_VELOCITY)) {
        scheduleOnRN(onClose);
      } else {
        translateY.value = withSpring(0, motion.spring);
      }
    },
  });

  const panelStyle = useAnimatedStyle(() => ({ transform: [{ translateY: translateY.value }] }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdrop.value * 0.55 }));

  if (!mounted) return null;

  return (
    <Modal transparent visible animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.fill}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.ink }, backdropStyle]}>
          <Pressable
            style={styles.fill}
            onPress={dismissible ? onClose : undefined}
            accessibilityRole="button"
            accessibilityLabel={t.uiClose}
          />
        </Animated.View>
        <View style={styles.anchor} pointerEvents="box-none">
          <Animated.View
            accessibilityViewIsModal
            style={[
              styles.panel,
              {
                backgroundColor: colors.surface,
                borderTopLeftRadius: radii.xl,
                borderTopRightRadius: radii.xl,
                paddingBottom: Math.max(insets.bottom, space.lg),
              },
              panelStyle,
            ]}
          >
            <GestureDetector gesture={pan}>
              <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm }}>
                <View style={[styles.grabber, { backgroundColor: colors.lineStrong }]} />
                {title || dismissible ? (
                  <View style={[styles.header, { marginTop: space.xs }]}>
                    <Text variant="heading" style={styles.title} numberOfLines={1}>
                      {title ?? ''}
                    </Text>
                    <IconButton icon="close" accessibilityLabel={t.uiClose} onPress={onClose} />
                  </View>
                ) : null}
              </View>
            </GestureDetector>
            <View style={[{ paddingHorizontal: space.lg }, contentStyle]}>{children}</View>
          </Animated.View>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  anchor: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end', alignItems: 'center' },
  panel: {
    width: '100%',
    maxWidth: Platform.OS === 'web' ? 520 : undefined,
    maxHeight: '90%',
  },
  grabber: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  title: { flex: 1 },
});
