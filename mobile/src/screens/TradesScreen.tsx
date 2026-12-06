import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Image } from 'expo-image';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Icon, motion, useTheme } from '../design';
import { Header } from '../components/Header';
import {
  Badge,
  Button,
  Chip,
  Divider,
  EmptyState,
  Money,
  Screen,
  Skeleton,
  Text,
  usePress,
} from '../components/ui';
import type { TextTone } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useInbox } from '../context/InboxContext';
import { useShopData } from '../context/ShopDataContext';
import { useAppModals } from '../context/AppModalsContext';
import { useTranslation } from '../locales/i18n';
import type { Product, TradeSession } from '../types';

type Translations = ReturnType<typeof useTranslation>['t'];

type Row =
  | { kind: 'section'; key: string; title: string; count?: number; collapsible?: boolean }
  | { kind: 'trade'; key: string; trade: TradeSession }
  | { kind: 'product'; key: string; product: Product; tradeCount: number; readyToShip: boolean };

const FINISHED = new Set(['COMPLETED', 'CANCELLED_WITHDRAWN']);
const THUMB = 56;
const DATE_LOCALE: Record<string, string> = { uz: 'uz-UZ', ru: 'ru-RU', en: 'en-US' };

/** One word for where a trade stands, coloured by what it means for the money. */
function stageOf(trade: TradeSession, t: Translations): { label: string; tone: TextTone } {
  switch (trade.status) {
    case 'NEGOTIATING':
      return { label: t.trNegTitle, tone: 'muted' };
    case 'MONEY_IN_SAFE_HOLD':
      return { label: trade.shippedAt ? t.trStepShipped : t.trCollapsedHeld, tone: 'plum' };
    case 'COMPLETED':
      return { label: t.trDoneTitle, tone: 'success' };
    case 'UNDER_INVESTIGATION':
      return { label: t.trDisputeTitle, tone: 'danger' };
    default:
      return { label: t.trCancelledTitle, tone: 'muted' };
  }
}

function productStatusOf(status: Product['status'], t: Translations): { label: string; tone: TextTone } {
  switch (status) {
    case 'AVAILABLE':
      return { label: t.tsStatusAvailable, tone: 'success' };
    case 'RESERVED_IN_TRADE':
      return { label: t.tsStatusReserved, tone: 'plum' };
    case 'SOLD':
      return { label: t.tsStatusSold, tone: 'muted' };
    default:
      return { label: t.tsStatusArchived, tone: 'muted' };
  }
}

/** Last activity: the newest message, else the trade's own update time. */
function lastActivity(trade: TradeSession): string {
  return trade.chatMessages?.[0]?.createdAt ?? trade.updatedAt ?? trade.createdAt ?? '';
}

/** Today → 14:05, otherwise → 3 dek. */
function formatWhen(iso: string, lang: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  if (sameDay) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return d.toLocaleDateString(DATE_LOCALE[lang], { day: 'numeric', month: 'short' });
}

/** Staggered rise for the first rows; plain beyond that or under reduced motion. */
function Enter({ index, reduceMotion, children }: { index: number; reduceMotion: boolean; children: React.ReactNode }) {
  if (reduceMotion || index >= motion.listEnter.maxItems) return <>{children}</>;
  return (
    <Animated.View entering={FadeInDown.delay(index * motion.listEnter.stagger).duration(motion.duration.base)}>
      {children}
    </Animated.View>
  );
}

function Thumb({ uri }: { uri?: string }) {
  const { colors, radii } = useTheme();
  return (
    <View style={[styles.thumb, { backgroundColor: colors.line, borderRadius: radii.sm }]}>
      {uri ? (
        <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={motion.imageFade} />
      ) : (
        <Icon name="package" size={20} color={colors.muted} />
      )}
    </View>
  );
}

function TradeRow({ trade, myId, unread, onPress }: { trade: TradeSession; myId?: string; unread: number; onPress: () => void }) {
  const { space } = useTheme();
  const { t, lang } = useTranslation();
  const { onPressIn, onPressOut, animatedStyle } = usePress();

  const iAmBuyer = trade.buyerId === myId;
  const partner = iAmBuyer ? trade.seller : trade.buyer;
  const role = iAmBuyer ? t.tsRoleSeller : t.tsRoleBuyer;
  const stage = stageOf(trade, t);
  const last = trade.chatMessages?.[0];
  const message = last && !last.isSystemEvent ? last.messageText : null;
  const hasUnread = unread > 0;

  return (
    <Pressable
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      accessibilityRole="button"
      accessibilityLabel={`${partner?.fullName ?? ''}, ${trade.product?.title ?? ''}, ${stage.label}`}
    >
      <Animated.View style={[styles.row, animatedStyle, { paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.md }]}>
        <Thumb uri={trade.product?.images?.[0]} />
        <View style={styles.copy}>
          <View style={[styles.line, { gap: space.sm }]}>
            <Text variant="bodyStrong" numberOfLines={1} style={styles.shrink}>
              {partner?.fullName ?? ''}
              <Text variant="small" tone="muted">{` · ${role}`}</Text>
            </Text>
            <Text variant="small" tone={hasUnread ? 'ink' : 'muted'}>
              {formatWhen(lastActivity(trade), lang)}
            </Text>
          </View>
          {message ? (
            <View style={[styles.line, { gap: space.sm }]}>
              <Text
                variant={hasUnread ? 'bodyStrong' : 'body'}
                tone={hasUnread ? 'ink' : 'muted'}
                numberOfLines={1}
                style={styles.shrink}
              >
                {message}
              </Text>
              {hasUnread ? <Badge count={unread} /> : null}
            </View>
          ) : null}
          <View style={[styles.line, { gap: space.sm }]}>
            <Text variant="small" tone="muted" numberOfLines={1} style={styles.shrink}>
              <Text variant="small" tone={stage.tone}>
                {stage.label}
              </Text>
              {trade.product?.title ? ` · ${trade.product.title}` : ''}
            </Text>
            {hasUnread && !message ? <Badge count={unread} /> : null}
          </View>
        </View>
      </Animated.View>
      <Divider inset={space.lg + THUMB + space.md} />
    </Pressable>
  );
}

function ProductRow({
  product,
  tradeCount,
  readyToShip,
  onPress,
  onEdit,
}: {
  product: Product;
  tradeCount: number;
  readyToShip: boolean;
  onPress: () => void;
  onEdit?: () => void;
}) {
  const { space } = useTheme();
  const { t } = useTranslation();
  const { onPressIn, onPressOut, animatedStyle } = usePress();
  const status = productStatusOf(product.status, t);

  return (
    <View>
      <View style={[styles.row, { paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.md }]}>
        <Pressable
          onPress={onPress}
          onPressIn={onPressIn}
          onPressOut={onPressOut}
          accessibilityRole="button"
          accessibilityLabel={`${product.title}, ${status.label}`}
          style={styles.copy}
        >
          <Animated.View style={[styles.row, animatedStyle, { gap: space.md }]}>
            <Thumb uri={product.images?.[0]} />
            <View style={styles.copy}>
              <Text variant="bodyStrong" numberOfLines={1}>
                {product.title}
              </Text>
              <Money amount={product.price} size="sm" tone={product.status === 'AVAILABLE' ? 'ink' : 'muted'} />
              <Text variant="small" tone="muted" numberOfLines={1}>
                <Text variant="small" tone={status.tone}>
                  {status.label}
                </Text>
                {tradeCount > 0 ? ` · ${t.tsTradeCount.replace('{n}', String(tradeCount))}` : ''}
                {readyToShip ? (
                  <Text variant="small" tone="plum">
                    {` · ${t.tsReadyToShip}`}
                  </Text>
                ) : null}
              </Text>
            </View>
          </Animated.View>
        </Pressable>
        {onEdit ? <Button label={t.editProduct} icon="edit" variant="quiet" size="sm" onPress={onEdit} /> : null}
      </View>
      <Divider inset={space.lg + THUMB + space.md} />
    </View>
  );
}

function SkeletonRows() {
  const { space, radii } = useTheme();
  return (
    <View>
      {[0, 1, 2, 3, 4].map((i) => (
        <View key={i} style={[styles.row, { paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.md }]}>
          <Skeleton width={THUMB} height={THUMB} radius={radii.sm} />
          <View style={[styles.copy, { gap: space.sm }]}>
            <Skeleton width="55%" height={14} />
            <Skeleton width="85%" height={14} />
            <Skeleton width="40%" height={12} />
          </View>
        </View>
      ))}
    </View>
  );
}

export function TradesScreen() {
  const { colors, space } = useTheme();
  const { t } = useTranslation();
  const reduceMotion = motion.useReducedMotion();
  const { currentUser } = useAuth();
  const { awaitingMe, unreadByTrade, refreshInbox } = useInbox();
  const { userTrades, isLoadingTrades, fetchUserTrades, myProducts, isLoadingMyProducts, fetchMyProducts } = useShopData();
  const { openAuth, openAddProduct, openAdmin, openNotifications, openProduct, openTrade } = useAppModals();
  const { view } = useLocalSearchParams<{ view?: string }>();
  const showProducts = view === 'products';
  const [showDone, setShowDone] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Refetch whenever the tab gains focus.
  useFocusEffect(
    useCallback(() => {
      fetchUserTrades();
      fetchMyProducts();
    }, [fetchUserTrades, fetchMyProducts]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    refreshInbox();
    try {
      await Promise.all([fetchUserTrades(), fetchMyProducts()]);
    } finally {
      setRefreshing(false);
    }
  }, [fetchUserTrades, fetchMyProducts, refreshInbox]);

  const chatRows = useMemo<Row[]>(() => {
    const awaitingIds = new Set(awaitingMe.map((a) => a.trade.id));
    const sorted = [...userTrades].sort((a, b) => lastActivity(b).localeCompare(lastActivity(a)));
    const mine: TradeSession[] = [];
    const active: TradeSession[] = [];
    const done: TradeSession[] = [];
    for (const trade of sorted) {
      if (FINISHED.has(trade.status)) done.push(trade);
      else if (awaitingIds.has(trade.id)) mine.push(trade);
      else active.push(trade);
    }
    const rows: Row[] = [];
    const push = (list: TradeSession[]) => list.forEach((trade) => rows.push({ kind: 'trade', key: trade.id, trade }));
    if (mine.length) {
      rows.push({ kind: 'section', key: 's-mine', title: t.actionStripTitle });
      push(mine);
    }
    if (active.length) {
      rows.push({ kind: 'section', key: 's-active', title: t.tsSectionActive });
      push(active);
    }
    if (done.length) {
      rows.push({ kind: 'section', key: 's-done', title: t.tsSectionDone, count: done.length, collapsible: true });
      if (showDone) push(done);
    }
    return rows;
  }, [userTrades, awaitingMe, showDone, t]);

  const productRows = useMemo<Row[]>(
    () =>
      myProducts.map((product) => {
        const trades = userTrades.filter((trade) => trade.productId === product.id);
        return {
          kind: 'product' as const,
          key: product.id,
          product,
          tradeCount: trades.length,
          readyToShip: trades.some((trade) => trade.banner?.canShip),
        };
      }),
    [myProducts, userTrades],
  );

  const rows = showProducts ? productRows : chatRows;
  const loading = showProducts ? isLoadingMyProducts : isLoadingTrades;

  const renderItem = ({ item, index }: { item: Row; index: number }) => {
    if (item.kind === 'section') {
      const title = item.count != null ? `${item.title} · ${item.count}` : item.title;
      const heading = (
        <View style={[styles.line, { paddingHorizontal: space.lg, paddingTop: space.xl, paddingBottom: space.xs }]}>
          <Text variant="label" tone="muted">
            {title}
          </Text>
          {item.collapsible ? (
            <Icon name={showDone ? 'chevron-down' : 'chevron-right'} size={16} color={colors.muted} />
          ) : null}
        </View>
      );
      if (!item.collapsible) return heading;
      return (
        <Pressable
          onPress={() => setShowDone((v) => !v)}
          accessibilityRole="button"
          accessibilityState={{ expanded: showDone }}
          accessibilityLabel={title}
        >
          {heading}
        </Pressable>
      );
    }
    if (item.kind === 'trade') {
      return (
        <Enter index={index} reduceMotion={reduceMotion}>
          <TradeRow
            trade={item.trade}
            myId={currentUser?.id}
            unread={unreadByTrade[item.trade.id] ?? 0}
            onPress={() => openTrade(item.trade.id)}
          />
        </Enter>
      );
    }
    const { product } = item;
    return (
      <Enter index={index} reduceMotion={reduceMotion}>
        <ProductRow
          product={product}
          tradeCount={item.tradeCount}
          readyToShip={item.readyToShip}
          onPress={() => openProduct(product)}
          onEdit={product.status === 'AVAILABLE' ? () => openAddProduct(product) : undefined}
        />
      </Enter>
    );
  };

  const listHeader = (
    <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.lg }}>
      <Text variant="title" accessibilityRole="header">
        {t.navTrades}
      </Text>
      <View style={[styles.segments, { gap: space.sm }]}>
        <Chip label={t.tsChats} icon="chat" selected={!showProducts} onPress={() => router.setParams({ view: 'chats' })} />
        <Chip
          label={t.profileMyListings}
          icon="package"
          selected={showProducts}
          onPress={() => router.setParams({ view: 'products' })}
        />
      </View>
      {showProducts && myProducts.length > 0 ? (
        <Button label={t.tsNewListing} icon="plus" variant="primary" fullWidth onPress={() => openAddProduct()} />
      ) : null}
    </View>
  );

  const listEmpty =
    loading && !refreshing ? (
      <SkeletonRows />
    ) : showProducts ? (
      <EmptyState
        icon="package"
        title={t.noProductsListed}
        message={t.noProductsSub}
        actionLabel={t.tsNewListing}
        actionIcon="plus"
        onAction={() => openAddProduct()}
      />
    ) : (
      <EmptyState
        icon="chat"
        title={t.noChatsYet}
        message={t.noChatsSub}
        actionLabel={t.goToMarket}
        actionIcon="store"
        onAction={() => router.navigate('/')}
      />
    );

  return (
    <Screen edges={['top']}>
      <StatusBar style="dark" />
      <Header onOpenAdmin={() => openAdmin()} onOpenNotifications={() => openNotifications()} onOpenAuth={() => openAuth()} />
      <FlatList
        key={showProducts ? 'products' : 'chats'}
        data={rows}
        keyExtractor={(item) => item.key}
        renderItem={renderItem}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
        contentContainerStyle={{ paddingBottom: space.xxxl }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.ink} colors={[colors.ink]} />
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  shrink: { flexShrink: 1 },
  segments: { flexDirection: 'row', flexWrap: 'wrap' },
  thumb: { width: THUMB, height: THUMB, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
});
