import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, IconName, motion, useTheme } from '../../design';
import { Text } from './Text';

export type ToastTone = 'neutral' | 'success' | 'danger';

interface ToastState {
  id: number;
  message: string;
  tone: ToastTone;
}

interface ToastApi {
  show: (message: string, options?: { tone?: ToastTone }) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const VISIBLE_MS = 2500;
const RISE = 12;
const TONE_ICON: Record<ToastTone, IconName | null> = { neutral: null, success: 'check-circle', danger: 'info' };

/** One toast at a time at the top of the screen; a new one replaces the current. */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const counter = useRef(0);

  const show = useCallback<ToastApi['show']>((message, options) => {
    counter.current += 1;
    setToast({ id: counter.current, message, tone: options?.tone ?? 'neutral' });
  }, []);

  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      {toast ? <ToastView key={toast.id} toast={toast} onDone={() => setToast(null)} /> : null}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}

function ToastView({ toast, onDone }: { toast: ToastState; onDone: () => void }) {
  const { colors, radii, space } = useTheme();
  const insets = useSafeAreaInsets();
  const reduced = motion.useReducedMotion();
  const progress = useSharedValue(reduced ? 1 : 0);

  useEffect(() => {
    const timing = { duration: motion.duration.base, easing: motion.easing };
    if (!reduced) progress.value = withTiming(1, timing);
    const hide = setTimeout(() => {
      if (reduced) onDone();
      else progress.value = withTiming(0, timing);
    }, VISIBLE_MS);
    const remove = setTimeout(onDone, VISIBLE_MS + motion.duration.base);
    return () => {
      clearTimeout(hide);
      clearTimeout(remove);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * -RISE }],
  }));

  const iconName = TONE_ICON[toast.tone];

  return (
    <View pointerEvents="none" style={[styles.host, { top: insets.top + space.sm, paddingHorizontal: space.lg }]}>
      <Animated.View
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={[
          styles.toast,
          { backgroundColor: colors.ink, borderRadius: radii.md, paddingHorizontal: space.lg, gap: space.sm },
          animatedStyle,
        ]}
      >
        {iconName ? <Icon name={iconName} size={18} color={colors.onInk} /> : null}
        <Text variant="body" tone="onInk" style={styles.text} numberOfLines={3}>
          {toast.message}
        </Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 1000 },
  toast: { minHeight: 48, maxWidth: 480, flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
  text: { flexShrink: 1 },
});
