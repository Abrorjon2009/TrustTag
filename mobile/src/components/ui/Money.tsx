import React, { useEffect, useRef, useState } from 'react';
import { StyleProp, StyleSheet, Text as RNText, TextStyle, View, ViewStyle } from 'react-native';
import { motion, useTheme } from '../../design';
import { useTranslation } from '../../locales/i18n';
import { formatUzs } from '../../utils/formatters';

export type MoneySize = 'hero' | 'md' | 'sm';
export type MoneyTone = 'ink' | 'plum' | 'muted' | 'success' | 'danger' | 'onPlum';

export interface MoneyProps {
  amount: number;
  size?: MoneySize;
  /** plum is reserved for money held in escrow. */
  tone?: MoneyTone;
  /** Defaults to the localised "so'm". Pass null to hide the unit. */
  unit?: string | null;
  /** Prefix such as "+" or "−" for ledger rows. */
  sign?: string;
  /** Count from the previous value when the amount changes (never on first render). */
  animate?: boolean;
  style?: StyleProp<ViewStyle>;
}

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

/** Count-up on change, driven by requestAnimationFrame so it works the same on web and native. */
function useCountUp(target: number, enabled: boolean) {
  const [shown, setShown] = useState(target);
  const shownRef = useRef(target);

  useEffect(() => {
    const from = shownRef.current;
    if (!enabled || from === target) {
      shownRef.current = target;
      setShown(target);
      return;
    }
    let frame = 0;
    const start = Date.now();
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / motion.duration.slow);
      const value = from + (target - from) * easeOutCubic(t);
      shownRef.current = value;
      setShown(value);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, enabled]);

  return shown;
}

export function Money({ amount, size = 'md', tone = 'ink', unit, sign = '', animate = true, style }: MoneyProps) {
  const { colors, type, fonts } = useTheme();
  const { t } = useTranslation();
  const reduced = motion.useReducedMotion();
  const shown = useCountUp(amount, animate && !reduced);
  const unitLabel = unit === undefined ? t.uiCurrency : unit;

  const numberStyle: TextStyle = {
    hero: type.money,
    md: { fontFamily: fonts.displaySemiBold, fontSize: 24, lineHeight: 30 },
    sm: type.price,
  }[size];
  const unitStyle: TextStyle = {
    hero: type.moneyUnit,
    md: { fontFamily: fonts.display, fontSize: 16, lineHeight: 22 },
    sm: type.small,
  }[size];
  const color = colors[tone];

  return (
    <View
      style={[styles.row, { gap: size === 'hero' ? 8 : 4 }, style]}
      accessible
      accessibilityLabel={`${sign}${formatUzs(amount)} ${unitLabel ?? ''}`.trim()}
    >
      <RNText style={[numberStyle, styles.tabular, { color }]} numberOfLines={1}>
        {sign}
        {formatUzs(shown)}
      </RNText>
      {unitLabel ? <RNText style={[unitStyle, { color }]}>{unitLabel}</RNText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'baseline', flexShrink: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
});
