import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import Animated, {
  FadeIn,
  FadeInLeft,
  FadeInUp,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { io, Socket } from 'socket.io-client';
import { ChatMessage, TradeSession } from '../types';
import { useAuth } from '../context/AuthContext';
import { useInbox } from '../context/InboxContext';
import { api, SOCKET_URL } from '../api/client';
import { useTranslation } from '../locales/i18n';
import { Icon, motion, useTheme } from '../design';
import { Avatar, Button, IconButton, Input, Money, Sheet, Skeleton, Text } from './ui';
import { ReviewModal } from './ReviewModal';
import { PaymentModal } from './PaymentModal';
import { WebModalFrame } from './WebModalFrame';

interface ChatTradeModalProps {
  tradeId: string | null;
  visible: boolean;
  refreshTrigger?: number;
  onClose: () => void;
  onOpenReport: (tradeSessionId: string) => void;
}

type ConfirmKind = 'received' | 'withdraw' | 'ship' | 'cancel';
type HapticKind = 'light' | 'success' | 'warning';
type Strings = ReturnType<typeof useTranslation>['t'];

// The panel collapses once the reader scrolls this far up from the newest message.
const COLLAPSE_AT = 160;
const EXPAND_AT = 60;
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function haptic(kind: HapticKind) {
  if (Platform.OS === 'web') return;
  const run =
    kind === 'light'
      ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
      : Haptics.notificationAsync(
          kind === 'success'
            ? Haptics.NotificationFeedbackType.Success
            : Haptics.NotificationFeedbackType.Warning,
        );
  run.catch(() => {});
}

function timeOf(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function errorText(err: unknown, fallback: string) {
  return err instanceof Error && err.message ? err.message : fallback;
}

function confirmCopy(kind: ConfirmKind | null, t: Strings, releaseDays: number) {
  switch (kind) {
    case 'received':
      return { title: t.trConfirmReceivedTitle, desc: t.trConfirmReceivedDesc };
    case 'withdraw':
      return { title: t.trConfirmWithdrawTitle, desc: t.trConfirmWithdrawDesc };
    case 'ship':
      return { title: t.trConfirmShipTitle, desc: t.trConfirmShipDesc.replace('{n}', String(releaseDays)) };
    case 'cancel':
      return { title: t.trConfirmCancelTitle, desc: t.trConfirmCancelDesc };
    default:
      return { title: '', desc: '' };
  }
}

// A padlock drawn from two Views; the shackle drops shut when the panel mounts.
function LockGlyph() {
  const { colors } = useTheme();
  const reduced = motion.useReducedMotion();
  const lift = useSharedValue(reduced ? 0 : -6);

  useEffect(() => {
    if (reduced) return;
    lift.value = withTiming(0, { duration: motion.duration.slow, easing: motion.easing });
  }, [lift, reduced]);

  const shackleStyle = useAnimatedStyle(() => ({ transform: [{ translateY: lift.value }] }));

  return (
    <View style={styles.lock} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[styles.lockShackle, { borderColor: colors.onPlum }, shackleStyle]} />
      <View style={[styles.lockBody, { backgroundColor: colors.onPlum }]}>
        <View style={[styles.lockKeyhole, { backgroundColor: colors.plum }]} />
      </View>
    </View>
  );
}

function Segment({ fill }: { fill: number }) {
  const { colors } = useTheme();
  const pct = Math.max(0, Math.min(1, fill)) * 100;
  return (
    <View style={[styles.segment, { backgroundColor: colors.plumTrack }]}>
      <View style={[styles.segmentFill, { width: `${pct}%`, backgroundColor: colors.plumSoft }]} />
    </View>
  );
}

// A text-only action that still meets the 48dp touch target.
function LinkAction({
  label,
  tone,
  onPress,
  disabled,
}: {
  label: string;
  tone: 'onPlum' | 'danger';
  onPress: () => void;
  disabled?: boolean;
}) {
  const { touchTarget } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.link,
        { minHeight: touchTarget, opacity: disabled ? 0.4 : pressed ? 0.6 : 1 },
      ]}
    >
      <Text variant="label" tone={tone} align="center" style={styles.underline}>
        {label}
      </Text>
    </Pressable>
  );
}

export const ChatTradeModal: React.FC<ChatTradeModalProps> = ({
  tradeId,
  visible,
  refreshTrigger = 0,
  onClose,
  onOpenReport,
}) => {
  const { currentUser, token, refreshCurrentUser } = useAuth();
  const { markTradeSeen } = useInbox();
  const { t } = useTranslation();
  const { colors, space, radii, touchTarget } = useTheme();
  const insets = useSafeAreaInsets();
  const reduced = motion.useReducedMotion();

  const [trade, setTrade] = useState<TradeSession | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [heldAmount, setHeldAmount] = useState(0);
  const [justCompleted, setJustCompleted] = useState(false);

  const [moreVisible, setMoreVisible] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmKind | null>(null);
  const [priceVisible, setPriceVisible] = useState(false);
  const [priceInput, setPriceInput] = useState('');
  const [priceError, setPriceError] = useState<string | null>(null);
  const [reviewVisible, setReviewVisible] = useState(false);
  const [paymentVisible, setPaymentVisible] = useState(false);

  const socketRef = useRef<Socket | null>(null);
  const listRef = useRef<FlatList<ChatMessage>>(null);
  const nearBottom = useRef(true);
  // Messages that existed when the room opened are shown without animation.
  const knownAtOpen = useRef<Set<string>>(new Set());
  const knownFor = useRef<string | null>(null);
  const prevStatus = useRef<string | null>(null);

  const loadTradeData = useCallback(async () => {
    if (!tradeId) return;
    try {
      const data: TradeSession = await api.getTrade(tradeId, currentUser?.id);
      if (knownFor.current !== tradeId) {
        knownFor.current = tradeId;
        knownAtOpen.current = new Set((data.chatMessages || []).map((m) => m.id));
      }
      setTrade(data);
      setMessages(data.chatMessages || []);
    } catch (err) {
      setActionError(errorText(err, t.trErrorGeneric));
    } finally {
      setIsLoading(false);
    }
  }, [tradeId, currentUser?.id, t.trErrorGeneric]);

  // A different trade resets per-room state.
  useEffect(() => {
    setTrade(null);
    setMessages([]);
    setCollapsed(false);
    setJustCompleted(false);
    setHeldAmount(0);
    setActionError(null);
    prevStatus.current = null;
    nearBottom.current = true;
  }, [tradeId]);

  // Live room: load, join the socket room, append messages, reload on status change.
  useEffect(() => {
    if (!visible || !tradeId) return;
    setIsLoading(true);
    loadTradeData();

    const socket = io(SOCKET_URL, { auth: { token } });
    socketRef.current = socket;
    socket.emit('join_trade', tradeId);
    socket.on('new_message', (msg: ChatMessage) => {
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      markTradeSeen(tradeId);
    });
    const onStatus = () => {
      loadTradeData();
      refreshCurrentUser();
    };
    socket.on('trade_status_updated', onStatus);
    socket.on('trade_status_changed', onStatus);

    return () => {
      socket.emit('leave_trade', tradeId);
      socket.disconnect();
      socketRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, tradeId, currentUser?.id, token, refreshTrigger]);

  const status = trade?.status;
  const agreedPrice = trade?.agreedPrice ?? 0;

  // The held amount counts up from zero once the plum panel is on screen.
  useEffect(() => {
    if (status !== 'MONEY_IN_SAFE_HOLD') return;
    if (reduced) {
      setHeldAmount(agreedPrice);
      return;
    }
    const id = setTimeout(() => setHeldAmount(agreedPrice), 60);
    return () => clearTimeout(id);
  }, [status, agreedPrice, reduced]);

  // Held → completed while the room is open: success haptic and a slide-in amount.
  useEffect(() => {
    if (!status) return;
    if (prevStatus.current === 'MONEY_IN_SAFE_HOLD' && status === 'COMPLETED') {
      setJustCompleted(true);
      haptic('success');
    }
    prevStatus.current = status;
  }, [status]);

  // The countdown ticks once a minute while money is held after shipping.
  useEffect(() => {
    if (status !== 'MONEY_IN_SAFE_HOLD' || !trade?.autoReleaseAt) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), MINUTE);
    return () => clearInterval(id);
  }, [status, trade?.autoReleaseAt]);

  const isBuyer = !!currentUser && trade?.buyerId === currentUser.id;
  const isSeller = !!currentUser && trade?.sellerId === currentUser.id;
  const otherPartyName = (isBuyer ? trade?.seller?.fullName : trade?.buyer?.fullName) || '';

  const subtitle = useMemo(() => {
    if (!trade) return '';
    if (isBuyer) {
      return t.trSellerLine
        .replace('{name}', trade.seller?.fullName || '')
        .replace('{n}', String(trade.seller?.successfulSalesCount ?? 0));
    }
    return t.trBuyerLine
      .replace('{name}', trade.buyer?.fullName || '')
      .replace('{n}', String(trade.buyer?.successfulBuysCount ?? 0));
  }, [trade, isBuyer, t]);

  const countdown = useMemo(() => {
    if (!trade?.autoReleaseAt) return null;
    const left = new Date(trade.autoReleaseAt).getTime() - now;
    if (left <= 0) return t.trReleasingSoon;
    const d = Math.floor(left / DAY);
    const h = Math.floor((left % DAY) / HOUR);
    const m = Math.max(1, Math.floor((left % HOUR) / MINUTE));
    const part = (tpl: string, n: number) => tpl.replace('{n}', String(n));
    const time =
      d > 0
        ? `${part(t.trDays, d)} ${part(t.trHours, h)}`
        : h > 0
          ? `${part(t.trHours, h)} ${part(t.trMinutes, m)}`
          : part(t.trMinutes, m);
    return t.trCountdown.replace('{time}', time);
  }, [trade?.autoReleaseAt, now, t]);

  const releaseFill = useMemo(() => {
    if (!trade?.shippedAt || !trade.autoReleaseAt) return 0;
    const start = new Date(trade.shippedAt).getTime();
    const end = new Date(trade.autoReleaseAt).getTime();
    if (end <= start) return 1;
    return (now - start) / (end - start);
  }, [trade?.shippedAt, trade?.autoReleaseAt, now]);

  const run = async (fn: () => Promise<unknown>, after?: () => void) => {
    setActionError(null);
    setBusy(true);
    try {
      await fn();
      await loadTradeData();
      refreshCurrentUser();
      after?.();
    } catch (err) {
      setActionError(errorText(err, t.trErrorGeneric));
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  const confirmAction = () => {
    if (!trade || !currentUser || !confirm) return;
    const id = trade.id;
    if (confirm === 'received') {
      run(
        () => api.receiveTrade(id, currentUser.id),
        () => setTimeout(() => setReviewVisible(true), 600),
      );
    } else if (confirm === 'withdraw') {
      run(() => api.withdrawTrade(id, currentUser.id));
    } else if (confirm === 'ship') {
      run(() => api.shipTrade(id, currentUser.id));
    } else {
      run(() => api.cancelTrade(id));
    }
  };

  const openConfirm = (kind: ConfirmKind) => {
    haptic('light');
    setMoreVisible(false);
    setConfirm(kind);
  };

  const openPrice = () => {
    setMoreVisible(false);
    setPriceError(null);
    setPriceInput(String(Math.round(agreedPrice)));
    setPriceVisible(true);
  };

  const savePrice = () => {
    if (!trade) return;
    const parsed = parseFloat(priceInput.replace(/[^\d.]/g, ''));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setPriceError(t.trPriceInvalid);
      return;
    }
    setPriceVisible(false);
    run(() => api.updateTradePrice(trade.id, parsed));
  };

  const openDispute = () => {
    if (!trade) return;
    haptic('warning');
    setMoreVisible(false);
    onOpenReport(trade.id);
  };

  const sendMessage = () => {
    const text = inputText.trim();
    if (!text || !tradeId || !socketRef.current) return;
    socketRef.current.emit('send_message', { tradeSessionId: tradeId, text });
    setInputText('');
    nearBottom.current = true;
  };

  const scrollToEnd = (animated: boolean) => {
    requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated }));
  };

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const fromBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height);
    nearBottom.current = fromBottom < EXPAND_AT;
    if (fromBottom > COLLAPSE_AT && !collapsed) setCollapsed(true);
    else if (fromBottom < EXPAND_AT && collapsed) setCollapsed(false);
  };

  const expandPanel = () => {
    setCollapsed(false);
    nearBottom.current = true;
    scrollToEnd(true);
  };

  if (!visible || !tradeId) return null;

  const held = status === 'MONEY_IN_SAFE_HOLD';
  const shipped = !!trade?.shippedAt;
  const panelBox = {
    borderRadius: radii.lg,
    padding: space.lg,
  };

  // ── Panels ─────────────────────────────────────────────────────────────
  const renderNegotiating = () => (
    <View style={[styles.panel, panelBox, { backgroundColor: colors.surface, borderColor: colors.line, gap: space.md }]}>
      <Text variant="heading">{t.trNegTitle}</Text>
      <Text variant="body" tone="muted">
        {isBuyer ? t.trNegBuyer : t.trNegSeller}
      </Text>
      <Money amount={agreedPrice} size="md" animate={false} />
      {isBuyer && (
        <Button
          label={t.trDeposit}
          icon="lock"
          fullWidth
          disabled={busy}
          onPress={() => {
            haptic('light');
            setPaymentVisible(true);
          }}
        />
      )}
      {(isBuyer || isSeller) && (
        <View style={[styles.row, { gap: space.sm }]}>
          <Button label={t.trEditPrice} variant="quiet" size="sm" icon="edit" onPress={openPrice} disabled={busy} style={styles.flex} />
          <Button label={t.trCancelTrade} variant="quiet" size="sm" onPress={() => openConfirm('cancel')} disabled={busy} style={styles.flex} />
        </View>
      )}
    </View>
  );

  const turnSentence = () => {
    if (isBuyer) return shipped ? t.trTurnBuyerCheck : t.trTurnBuyerWait;
    if (isSeller) return shipped ? t.trTurnSellerWait : t.trTurnSellerShip;
    return null;
  };

  const renderHeld = () => {
    const sentence = turnSentence();
    return (
      <View style={{ gap: space.xs }}>
        <View style={[styles.panel, panelBox, { backgroundColor: colors.plum, borderColor: colors.plum, gap: space.md }]}>
          <View style={[styles.row, { gap: space.md }]}>
            <LockGlyph />
            <View style={styles.flex}>
              <Text variant="label" tone="plumSoft">
                {t.trHeldTitle}
              </Text>
              <Money amount={heldAmount} size="hero" tone="onPlum" />
            </View>
          </View>

          <View style={{ gap: space.xs }}>
            <View style={[styles.row, { gap: space.xs }]}>
              <Segment fill={1} />
              <Segment fill={shipped ? 1 : 0} />
              <Segment fill={shipped ? releaseFill : 0} />
            </View>
            <View style={[styles.row, { gap: space.xs }]}>
              <Text variant="small" tone="plumSoft" style={styles.flex}>
                {t.trStepHeld}
              </Text>
              <Text variant="small" tone="plumSoft" style={styles.flex} align="center">
                {t.trStepShipped}
              </Text>
              <Text variant="small" tone="plumSoft" style={styles.flex} align="right">
                {t.trStepReleased}
              </Text>
            </View>
          </View>

          {sentence && (
            <Text variant="bodyStrong" tone="onPlum">
              {sentence}
            </Text>
          )}
          {shipped && countdown && (
            <View style={[styles.row, { gap: space.xs }]}>
              <Icon name="clock" size={16} color={colors.plumSoft} />
              <Text variant="small" tone="plumSoft">
                {countdown}
              </Text>
            </View>
          )}

          {isBuyer && (
            <Button label={t.trReceived} icon="check-circle" fullWidth disabled={busy} onPress={() => openConfirm('received')} />
          )}
          {isSeller && !shipped && (
            <Button label={t.trShip} icon="truck" fullWidth disabled={busy} onPress={() => openConfirm('ship')} />
          )}
          {isBuyer && !shipped && (
            <LinkAction label={t.trWithdraw} tone="onPlum" onPress={() => openConfirm('withdraw')} disabled={busy} />
          )}
        </View>
        {(isBuyer || isSeller) && <LinkAction label={t.trDisputeLink} tone="danger" onPress={openDispute} />}
      </View>
    );
  };

  const renderCompleted = () => (
    <View style={[styles.panel, panelBox, { backgroundColor: colors.surface, borderColor: colors.line, gap: space.md }]}>
      <View style={[styles.row, { gap: space.sm }]}>
        <Icon name="check-circle" size={22} color={colors.success} />
        <Text variant="heading" tone="success">
          {t.trDoneTitle}
        </Text>
      </View>
      <Animated.View entering={justCompleted && !reduced ? FadeInLeft.duration(motion.duration.slow) : undefined}>
        <Money amount={agreedPrice} size="md" tone="success" animate={false} />
      </Animated.View>
      <Text variant="body" tone="muted">
        {t.trDoneNote}
      </Text>
      {isBuyer && !trade?.review && (
        <Button label={t.trLeaveReview} variant="secondary" fullWidth onPress={() => setReviewVisible(true)} />
      )}
    </View>
  );

  const renderCancelled = () => (
    <View style={[styles.panel, panelBox, { backgroundColor: colors.surface, borderColor: colors.line, gap: space.sm }]}>
      <Text variant="heading" tone="muted">
        {t.trCancelledTitle}
      </Text>
      {!!trade?.depositedAt && (
        <Text variant="body" tone="muted">
          {t.trCancelledRefund}
        </Text>
      )}
    </View>
  );

  const renderDispute = () => (
    <View style={[styles.panel, panelBox, { backgroundColor: colors.surface, borderColor: colors.danger, gap: space.sm }]}>
      <View style={[styles.row, { gap: space.sm }]}>
        <Icon name="alert" size={20} color={colors.danger} />
        <Text variant="heading" tone="danger">
          {t.trDisputeTitle}
        </Text>
      </View>
      <Money amount={agreedPrice} size="md" tone="muted" animate={false} />
      <Text variant="body" tone="muted">
        {t.trDisputeNote}
      </Text>
    </View>
  );

  const renderPanel = () => {
    if (!trade) return null;
    switch (trade.status) {
      case 'NEGOTIATING':
        return renderNegotiating();
      case 'MONEY_IN_SAFE_HOLD':
        return renderHeld();
      case 'COMPLETED':
        return renderCompleted();
      case 'CANCELLED_WITHDRAWN':
        return renderCancelled();
      case 'UNDER_INVESTIGATION':
        return renderDispute();
      default:
        return null;
    }
  };

  const collapsedLabel = () => {
    if (held) return t.trCollapsedHeld;
    if (status === 'NEGOTIATING') return t.trNegTitle;
    if (status === 'COMPLETED') return t.trDoneTitle;
    if (status === 'UNDER_INVESTIGATION') return t.trDisputeTitle;
    return t.trCancelledTitle;
  };

  const renderCollapsed = () => (
    <Pressable
      onPress={expandPanel}
      accessibilityRole="button"
      accessibilityLabel={collapsedLabel()}
      style={[
        styles.collapsed,
        {
          minHeight: touchTarget,
          borderRadius: radii.md,
          paddingHorizontal: space.lg,
          gap: space.sm,
          backgroundColor: held ? colors.plum : colors.surface,
          borderColor: held ? colors.plum : colors.line,
        },
      ]}
    >
      {held && <Icon name="lock" size={16} color={colors.onPlum} />}
      <Text variant="label" tone={held ? 'onPlum' : 'ink'} style={styles.flex} numberOfLines={1}>
        {collapsedLabel()}
      </Text>
      <Money amount={agreedPrice} size="sm" tone={held ? 'onPlum' : 'ink'} animate={false} />
    </Pressable>
  );

  // ── Chat ───────────────────────────────────────────────────────────────
  const renderMessage = ({ item }: { item: ChatMessage }) => {
    const isNew = !knownAtOpen.current.has(item.id) && !reduced;
    if (item.isSystemEvent) {
      return (
        <Animated.View
          entering={isNew ? FadeIn.duration(motion.duration.base) : undefined}
          style={[styles.system, { paddingVertical: space.xs, paddingHorizontal: space.xl }]}
        >
          <Text variant="small" tone="muted" align="center">
            {item.messageText}
          </Text>
        </Animated.View>
      );
    }
    const mine = item.senderId === currentUser?.id;
    const entering = !isNew
      ? undefined
      : mine
        ? FadeInUp.springify().damping(motion.spring.damping).stiffness(motion.spring.stiffness)
        : FadeIn.duration(motion.duration.base);
    return (
      <Animated.View
        entering={entering}
        style={[styles.msgRow, { gap: space.sm, justifyContent: mine ? 'flex-end' : 'flex-start' }]}
      >
        {!mine && <Avatar name={item.sender?.fullName} uri={item.sender?.avatarUrl ?? undefined} size={28} />}
        <View
          style={[
            styles.bubble,
            {
              borderRadius: radii.lg,
              paddingHorizontal: space.md,
              paddingVertical: space.sm,
              backgroundColor: mine ? colors.bubbleOut : colors.surface,
              borderColor: mine ? colors.bubbleOut : colors.line,
              borderBottomRightRadius: mine ? radii.sm / 2 : radii.lg,
              borderBottomLeftRadius: mine ? radii.lg : radii.sm / 2,
            },
          ]}
        >
          <Text variant="body">{item.messageText}</Text>
          <Text variant="small" tone="muted" align="right">
            {timeOf(item.createdAt)}
          </Text>
        </View>
      </Animated.View>
    );
  };

  const canSend = inputText.trim().length > 0;
  const thumb = trade?.product?.images?.[0];
  // Mirrors server/src/routes/trades.ts ship: ONLINE goods auto-release after 1 day, others 5.
  const copy = confirmCopy(confirm, t, trade?.product?.productType === 'ONLINE' ? 1 : 5);
  const fade = (key: string, child: React.ReactNode) => (
    <Animated.View
      key={key}
      entering={reduced ? undefined : FadeIn.duration(motion.duration.base)}
      exiting={reduced ? undefined : FadeOut.duration(motion.duration.fast)}
    >
      {child}
    </Animated.View>
  );

  return (
    <Modal visible animationType="slide" transparent={false} onRequestClose={onClose}>
      <WebModalFrame>
        <View style={[styles.flex, { backgroundColor: colors.paper }]}>
          {/* Top bar */}
          <View
            style={[
              styles.topBar,
              {
                paddingTop: insets.top + space.xs,
                paddingHorizontal: space.sm,
                paddingBottom: space.sm,
                gap: space.sm,
                borderBottomColor: colors.line,
              },
            ]}
          >
            <IconButton icon="arrow-left" accessibilityLabel={t.uiClose} onPress={onClose} />
            {thumb ? (
              <Image
                source={{ uri: thumb }}
                style={[styles.thumb, { borderRadius: radii.sm, backgroundColor: colors.line }]}
                contentFit="cover"
                transition={motion.imageFade}
              />
            ) : (
              <View style={[styles.thumb, styles.center, { borderRadius: radii.sm, backgroundColor: colors.line }]}>
                <Icon name="package" size={20} color={colors.muted} />
              </View>
            )}
            <View style={styles.flex}>
              {trade ? (
                <>
                  <Text variant="bodyStrong" numberOfLines={1}>
                    {trade.product?.title}
                  </Text>
                  <Text variant="small" tone="muted" numberOfLines={1}>
                    {subtitle}
                  </Text>
                </>
              ) : (
                <View style={{ gap: space.xs }}>
                  <Skeleton width="70%" height={14} />
                  <Skeleton width="45%" height={12} />
                </View>
              )}
            </View>
            <IconButton icon="more" accessibilityLabel={t.trMore} onPress={() => setMoreVisible(true)} disabled={!trade} />
          </View>

          <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            {/* Status panel */}
            <View style={{ paddingHorizontal: space.lg, paddingTop: space.md, gap: space.xs }}>
              {isLoading && !trade ? (
                <Skeleton height={168} radius={radii.lg} />
              ) : collapsed ? (
                fade('collapsed', renderCollapsed())
              ) : (
                fade('full', renderPanel())
              )}
              {!!actionError && (
                <Text variant="small" tone="danger" accessibilityLiveRegion="polite">
                  {actionError}
                </Text>
              )}
            </View>

            {/* Messages */}
            <FlatList
              ref={listRef}
              style={styles.flex}
              data={messages}
              keyExtractor={(m) => m.id}
              renderItem={renderMessage}
              contentContainerStyle={{ padding: space.lg, gap: space.sm, flexGrow: 1 }}
              onScroll={onScroll}
              scrollEventThrottle={32}
              onContentSizeChange={() => {
                if (nearBottom.current) scrollToEnd(knownAtOpen.current.size !== messages.length);
              }}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={
                isLoading ? undefined : (
                  <View style={[styles.flex, styles.center, { padding: space.xl }]}>
                    <Text variant="body" tone="muted" align="center">
                      {t.trEmptyChat}
                    </Text>
                  </View>
                )
              }
            />

            {/* Input row */}
            <View
              style={[
                styles.inputBar,
                {
                  backgroundColor: colors.surface,
                  borderTopColor: colors.line,
                  paddingHorizontal: space.lg,
                  paddingTop: space.sm,
                  paddingBottom: Math.max(insets.bottom, space.md),
                  gap: space.sm,
                },
              ]}
            >
              <TextInput
                value={inputText}
                onChangeText={setInputText}
                placeholder={t.trInputPlaceholder}
                placeholderTextColor={colors.muted}
                onSubmitEditing={sendMessage}
                returnKeyType="send"
                submitBehavior="submit"
                accessibilityLabel={t.trInputPlaceholder}
                style={[
                  styles.input,
                  {
                    minHeight: touchTarget,
                    borderRadius: radii.md,
                    borderColor: colors.lineStrong,
                    backgroundColor: colors.surface,
                    color: colors.ink,
                    paddingHorizontal: space.md,
                  },
                ]}
              />
              <Pressable
                onPress={sendMessage}
                disabled={!canSend}
                accessibilityRole="button"
                accessibilityLabel={t.trSend}
                style={({ pressed }) => [
                  styles.send,
                  {
                    width: touchTarget,
                    height: touchTarget,
                    backgroundColor: colors.ink,
                    opacity: !canSend ? 0.35 : pressed ? 0.75 : 1,
                  },
                ]}
              >
                <Icon name="send" size={20} color={colors.onInk} />
              </Pressable>
            </View>
          </KeyboardAvoidingView>

          {/* More */}
          <Sheet visible={moreVisible} onClose={() => setMoreVisible(false)} title={t.trMoreTitle}>
            <View style={{ gap: space.sm, paddingTop: space.sm }}>
              {status === 'NEGOTIATING' && (isBuyer || isSeller) && (
                <>
                  <Button label={t.trEditPrice} variant="secondary" icon="edit" fullWidth onPress={openPrice} />
                  <Button label={t.trCancelTrade} variant="secondary" icon="close" fullWidth onPress={() => openConfirm('cancel')} />
                </>
              )}
              <Button label={t.trReportProblem} variant="secondary" icon="flag" fullWidth onPress={openDispute} />
            </View>
          </Sheet>

          {/* Confirm */}
          <Sheet
            visible={!!confirm}
            onClose={() => {
              if (!busy) setConfirm(null);
            }}
            dismissible={!busy}
            title={copy.title}
          >
            <View style={{ gap: space.lg, paddingTop: space.sm }}>
              <Text variant="body" tone="muted">
                {copy.desc}
              </Text>
              <View style={[styles.row, { gap: space.sm }]}>
                <Button label={t.trBack} variant="secondary" onPress={() => setConfirm(null)} disabled={busy} style={styles.flex} />
                <Button
                  label={t.trConfirmYes}
                  variant={confirm === 'cancel' || confirm === 'withdraw' ? 'danger' : 'primary'}
                  onPress={confirmAction}
                  loading={busy}
                  style={styles.flex}
                />
              </View>
            </View>
          </Sheet>

          {/* Price */}
          <Sheet visible={priceVisible} onClose={() => setPriceVisible(false)} title={t.trPriceTitle}>
            <View style={{ gap: space.lg, paddingTop: space.sm }}>
              <Input
                label={t.trPriceLabel}
                value={priceInput}
                onChangeText={(v) => {
                  setPriceInput(v);
                  setPriceError(null);
                }}
                keyboardType="numeric"
                error={priceError ?? undefined}
                trailing={
                  <Text variant="label" tone="muted">
                    {t.uiCurrency}
                  </Text>
                }
                onSubmitEditing={savePrice}
              />
              <View style={[styles.row, { gap: space.sm }]}>
                <Button label={t.trBack} variant="secondary" onPress={() => setPriceVisible(false)} style={styles.flex} />
                <Button label={t.trConfirmYes} onPress={savePrice} style={styles.flex} />
              </View>
            </View>
          </Sheet>

          <ReviewModal
            visible={reviewVisible}
            tradeSessionId={trade?.id || null}
            targetUserId={isBuyer ? trade?.sellerId || null : trade?.buyerId || null}
            targetUserName={otherPartyName}
            onClose={() => setReviewVisible(false)}
            onReviewSubmitted={() => loadTradeData()}
          />
          <PaymentModal
            visible={paymentVisible}
            amount={agreedPrice}
            tradeSessionId={trade?.id}
            onClose={() => setPaymentVisible(false)}
            onPaymentSuccess={() => {
              loadTradeData();
              refreshCurrentUser();
            }}
          />
        </View>
      </WebModalFrame>
    </Modal>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  thumb: { width: 40, height: 40, overflow: 'hidden' },
  panel: { borderWidth: StyleSheet.hairlineWidth },
  lock: { width: 28, height: 34, alignItems: 'center', justifyContent: 'flex-end' },
  lockShackle: {
    width: 16,
    height: 16,
    borderWidth: 2.5,
    borderBottomWidth: 0,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    marginBottom: -4,
  },
  lockBody: { width: 24, height: 18, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  lockKeyhole: { width: 4, height: 7, borderRadius: 2 },
  segment: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden' },
  segmentFill: { height: '100%', borderRadius: 3 },
  link: { alignItems: 'center', justifyContent: 'center' },
  underline: { textDecorationLine: 'underline' },
  collapsed: { flexDirection: 'row', alignItems: 'center', borderWidth: StyleSheet.hairlineWidth },
  system: { alignSelf: 'center', maxWidth: '90%' },
  msgRow: { flexDirection: 'row', alignItems: 'flex-end' },
  bubble: { maxWidth: '78%', borderWidth: StyleSheet.hairlineWidth, gap: 2 },
  inputBar: { flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, borderWidth: 1, fontSize: 16 },
  send: { borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
});
