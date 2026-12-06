import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Icon, motion, useTheme } from '../../design';
import { Button, Money, Text } from '../ui';
import { useTranslation } from '../../locales/i18n';
import type { TradeSession, Wallet } from '../../types';
import { HeldTradesList } from './HeldTradesList';

interface Props {
  wallet: Wallet;
  heldTotal: number;
  /** Trades this user paid for, waiting in the vault. */
  paid: TradeSession[];
  /** Trades this user sold, money waiting in the vault for them. */
  incoming: TradeSession[];
  canTopup: boolean;
  onTopup: () => void;
  onWithdraw: () => void;
  onOpenTrade: (id: string) => void;
}

/**
 * The vault: a paper sheet with spendable money, and under it a plum layer
 * that peeks out with the money held in trades. Tap the layer to open it.
 */
export function VaultCard({ wallet, heldTotal, paid, incoming, canTopup, onTopup, onWithdraw, onOpenTrade }: Props) {
  const { colors, radii, space } = useTheme();
  const { t } = useTranslation();
  const reduceMotion = motion.useReducedMotion();
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const hasHeld = paid.length + incoming.length > 0;

  // Countdowns only matter while the layer is open; tick once a minute.
  useEffect(() => {
    if (!open) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, [open]);

  useEffect(() => {
    if (!hasHeld) setOpen(false);
  }, [hasHeld]);

  const rotation = useSharedValue(0);
  useEffect(() => {
    rotation.value = reduceMotion ? (open ? 180 : 0) : withTiming(open ? 180 : 0, { duration: motion.duration.base });
  }, [open, reduceMotion, rotation]);
  const chevronStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${rotation.value}deg` }] }));

  const LIP = space.xxl;

  return (
    <View>
      <View
        style={[
          styles.sheet,
          {
            backgroundColor: colors.surface,
            borderColor: colors.line,
            borderRadius: radii.xl,
            padding: space.xl,
            gap: space.lg,
          },
        ]}
      >
        <View style={{ gap: space.xs }}>
          <Text variant="label" tone="muted">
            {t.wlAvailable}
          </Text>
          <Money amount={wallet.availableBalance} size="hero" />
          {wallet.frozenBalance > 0 ? (
            <View style={[styles.inline, { gap: space.xs }]}>
              <Icon name="lock" size={14} color={colors.muted} />
              <Text variant="small" tone="muted">
                {t.wlFrozen}
              </Text>
              <Money amount={wallet.frozenBalance} size="sm" tone="muted" />
            </View>
          ) : null}
        </View>
        <View style={{ gap: space.sm }}>
          {canTopup ? <Button label={t.wlTopup} icon="plus" onPress={onTopup} fullWidth /> : null}
          <Button
            label={t.wlWithdraw}
            icon="card"
            variant="secondary"
            onPress={onWithdraw}
            disabled={wallet.availableBalance <= 0}
            fullWidth
          />
        </View>
      </View>

      <View
        style={[
          styles.layer,
          {
            backgroundColor: colors.plum,
            borderBottomLeftRadius: radii.xl,
            borderBottomRightRadius: radii.xl,
            marginTop: -LIP,
            paddingTop: LIP,
          },
        ]}
      >
        <Pressable
          onPress={hasHeld ? () => setOpen((v) => !v) : undefined}
          disabled={!hasHeld}
          accessibilityRole={hasHeld ? 'button' : undefined}
          accessibilityState={hasHeld ? { expanded: open } : undefined}
          accessibilityLabel={hasHeld ? t.wlShowHeld : undefined}
          style={[styles.inline, { gap: space.sm, paddingHorizontal: space.xl, paddingVertical: space.md, minHeight: 56 }]}
        >
          <Icon name="lock" size={18} color={colors.onPlum} />
          <View style={styles.flex}>
            <Text variant="bodyStrong" tone="onPlum">
              {t.wlHeld}
            </Text>
            {!hasHeld ? (
              <Text variant="small" tone="plumSoft">
                {t.wlHeldEmpty}
              </Text>
            ) : null}
          </View>
          <Money amount={heldTotal} size="md" tone="onPlum" />
          {hasHeld ? (
            <Animated.View style={chevronStyle}>
              <Icon name="chevron-down" size={20} color={colors.onPlum} />
            </Animated.View>
          ) : null}
        </Pressable>

        {open ? (
          <Animated.View
            entering={reduceMotion ? undefined : FadeIn.duration(motion.duration.base)}
            style={{ paddingHorizontal: space.xl, paddingBottom: space.lg, gap: space.lg }}
          >
            <Text variant="small" tone="plumSoft">
              {t.wlHeldHint}
            </Text>
            <HeldTradesList title={t.wlHeldByMe} trades={paid} now={now} onOpenTrade={onOpenTrade} />
            <HeldTradesList title={t.wlIncoming} trades={incoming} now={now} onOpenTrade={onOpenTrade} />
          </Animated.View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { borderWidth: StyleSheet.hairlineWidth, zIndex: 1 },
  layer: { zIndex: 0 },
  inline: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1, minWidth: 0 },
});
