import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { Image } from 'expo-image';
import { Icon, motion, useTheme } from '../../design';
import { Money, Text, usePress } from '../ui';
import { useTranslation } from '../../locales/i18n';
import type { TradeSession } from '../../types';
import { formatTimeLeft } from '../../utils/countdown';

const THUMB = 44;

function HeldRow({ trade, now, onPress }: { trade: TradeSession; now: number; onPress: () => void }) {
  const { colors, radii, space } = useTheme();
  const { t } = useTranslation();
  const { onPressIn, onPressOut, animatedStyle } = usePress();
  const uri = trade.product?.images?.[0];

  // Before shipping nothing counts down; after shipping the auto-release clock runs.
  let when = t.wlAwaitingShipment;
  if (trade.autoReleaseAt) {
    const left = formatTimeLeft(trade.autoReleaseAt, now, t);
    when = left ? t.wlTimeLeft.replace('{time}', left) : t.trReleasingSoon;
  }

  return (
    <Pressable
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      accessibilityRole="button"
      accessibilityLabel={`${trade.product?.title ?? ''}, ${when}`}
    >
      <Animated.View style={[styles.row, animatedStyle, { gap: space.md, paddingVertical: space.sm }]}>
        <View style={[styles.thumb, { backgroundColor: colors.plumTrack, borderRadius: radii.sm }]}>
          {uri ? (
            <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={motion.imageFade} />
          ) : (
            <Icon name="package" size={18} color={colors.onPlum} />
          )}
        </View>
        <View style={styles.copy}>
          <Text variant="bodyStrong" tone="onPlum" numberOfLines={1}>
            {trade.product?.title ?? ''}
          </Text>
          <Text variant="small" tone="plumSoft" numberOfLines={1}>
            {when}
          </Text>
        </View>
        <Money amount={trade.agreedPrice} size="sm" tone="onPlum" animate={false} />
      </Animated.View>
    </Pressable>
  );
}

interface GroupProps {
  title: string;
  trades: TradeSession[];
  now: number;
  onOpenTrade: (id: string) => void;
}

/** One side of the held money ("you paid" or "coming to you") with its trades. */
export function HeldTradesList({ title, trades, now, onOpenTrade }: GroupProps) {
  const { space } = useTheme();
  if (trades.length === 0) return null;
  const total = trades.reduce((sum, tr) => sum + (tr.agreedPrice || 0), 0);

  return (
    <View style={{ gap: space.xs }}>
      <View style={styles.header}>
        <Text variant="label" tone="plumSoft">
          {title}
        </Text>
        <Money amount={total} size="sm" tone="onPlum" animate={false} />
      </View>
      {trades.map((trade) => (
        <HeldRow key={trade.id} trade={trade} now={now} onPress={() => onOpenTrade(trade.id)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  thumb: { width: THUMB, height: THUMB, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
