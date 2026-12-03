import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import Animated from 'react-native-reanimated';
import { Icon, IconName, motion, useTheme } from '../design';
import { Money, Text, usePress } from './ui';
import { AwaitingAction, AwaitingTrade, useInbox } from '../context/InboxContext';
import { useAppModals } from '../context/AppModalsContext';
import { useTranslation } from '../locales/i18n';

const ACTION_ICON: Record<AwaitingAction, IconName> = { pay: 'lock', ship: 'truck', confirm: 'check-circle' };

function Tile({ item, onPress }: { item: AwaitingTrade; onPress: () => void }) {
  const { colors, radii, space } = useTheme();
  const { t } = useTranslation();
  const { onPressIn, onPressOut, animatedStyle } = usePress();
  const { trade, action } = item;
  const verb = action === 'pay' ? t.actionPay : action === 'ship' ? t.actionShip : t.actionConfirm;
  const image = trade.product?.images?.[0];

  return (
    <Pressable
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      accessibilityRole="button"
      accessibilityLabel={`${verb}: ${trade.product?.title ?? ''}`}
    >
      <Animated.View
        style={[
          styles.tile,
          animatedStyle,
          {
            backgroundColor: colors.surface,
            borderColor: colors.line,
            borderRadius: radii.lg,
            padding: space.md,
            gap: space.md,
          },
        ]}
      >
        <View style={[styles.thumb, { backgroundColor: colors.line, borderRadius: radii.sm }]}>
          {image ? (
            <Image
              source={{ uri: image }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              transition={motion.imageFade}
            />
          ) : (
            <Icon name="package" size={20} color={colors.muted} />
          )}
        </View>
        <View style={styles.copy}>
          <View style={[styles.verbRow, { gap: space.xs }]}>
            <Icon name={ACTION_ICON[action]} size={14} color={colors.ink} strokeWidth={2} />
            <Text variant="label" numberOfLines={1} style={styles.verb}>
              {verb}
            </Text>
          </View>
          <Money amount={trade.agreedPrice} size="sm" tone={action === 'pay' ? 'ink' : 'plum'} />
        </View>
      </Animated.View>
    </Pressable>
  );
}

interface ActionStripProps {
  /** Override for previews (/dev-ui); defaults to the inbox's awaiting trades. */
  items?: AwaitingTrade[];
  /** Override for previews; defaults to opening the trade chat. */
  onOpen?: (tradeId: string) => void;
}

/** "Navbat sizda": trades where the next step is mine. Hidden when there are none. */
export function ActionStrip({ items, onOpen }: ActionStripProps) {
  const { colors, space } = useTheme();
  const { t } = useTranslation();
  const { awaitingMe } = useInbox();
  const { openTrade } = useAppModals();
  const list = items ?? awaitingMe;
  if (list.length === 0) return null;

  return (
    <View style={{ paddingTop: space.sm, paddingBottom: space.md }}>
      <View style={[styles.titleRow, { paddingHorizontal: space.lg, marginBottom: space.sm, gap: space.sm }]}>
        <View style={[styles.pulse, { backgroundColor: colors.saffron }]} />
        <Text variant="bodyStrong">{t.actionStripTitle}</Text>
        <Text variant="small" tone="muted">
          {list.length}
        </Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.sm }}
      >
        {list.map((item) => (
          <Tile
            key={item.trade.id}
            item={item}
            onPress={() => (onOpen ? onOpen(item.trade.id) : openTrade(item.trade.id))}
          />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  pulse: { width: 8, height: 8, borderRadius: 4 },
  tile: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, width: 228 },
  thumb: { width: 40, height: 40, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, gap: 2 },
  verbRow: { flexDirection: 'row', alignItems: 'center' },
  verb: { flexShrink: 1 },
});
