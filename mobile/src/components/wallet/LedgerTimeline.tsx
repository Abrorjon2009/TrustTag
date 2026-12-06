import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { motion, useTheme } from '../../design';
import { EmptyState, Money, Text } from '../ui';
import { useTranslation } from '../../locales/i18n';
import type { LedgerEntry } from '../../types';
import { dayKey, dayLabel, formatClock } from '../../utils/time';

type T = ReturnType<typeof useTranslation>['t'];

/** One plain sentence per ledger type. Server `notes` are never shown. */
function describe(entry: LedgerEntry, t: T): string {
  switch (entry.txType) {
    case 'DEPOSIT_TOPUP':
      return t.wlTxTopup;
    case 'ESCROW_LOCK':
      return t.wlTxLock;
    case 'ESCROW_RELEASE_PAYOUT':
      return entry.isCredit ? t.wlTxRelease : t.wlTxOther;
    case 'ESCROW_REFUND_WITHDRAWAL':
      return entry.isCredit ? t.wlTxRefund : t.wlTxOther;
    case 'CASH_OUT_REQUEST': {
      const card = entry.externalTxId?.trim();
      return card ? t.wlTxCashOut.replace('{card}', card) : t.wlTxCashOutPlain;
    }
    case 'WELCOME_BONUS':
      return t.wlTxWelcome;
    case 'DISPUTE_FREEZE':
      return t.wlTxFreeze;
    case 'DISPUTE_PAYOUT':
      return t.wlTxDisputePayout;
    case 'DISPUTE_UNFREEZE':
      return t.wlTxUnfreeze;
    default:
      return t.wlTxOther;
  }
}

function Enter({ index, reduceMotion, children }: { index: number; reduceMotion: boolean; children: React.ReactNode }) {
  if (reduceMotion || index >= motion.listEnter.maxItems) return <>{children}</>;
  return (
    <Animated.View entering={FadeInDown.delay(index * motion.listEnter.stagger).duration(motion.duration.base)}>
      {children}
    </Animated.View>
  );
}

function Row({ entry }: { entry: LedgerEntry }) {
  const { colors, space } = useTheme();
  const { t } = useTranslation();
  const held = entry.txType === 'ESCROW_LOCK' || entry.txType === 'DISPUTE_FREEZE';
  const dot = held ? colors.plum : entry.isCredit ? colors.success : colors.ink;
  const sentence = describe(entry, t);

  return (
    <View style={[styles.row, { gap: space.md, paddingVertical: space.md }]}>
      <View style={[styles.dot, { backgroundColor: dot }]} />
      <View style={styles.copy}>
        <Text variant="body" numberOfLines={2}>
          {sentence}
        </Text>
        <Text variant="small" tone="muted">
          {formatClock(entry.createdAt)}
        </Text>
      </View>
      <Money
        amount={entry.amount}
        size="sm"
        tone={held ? 'plum' : entry.isCredit ? 'success' : 'ink'}
        sign={entry.isCredit ? '+' : '−'}
        animate={false}
      />
    </View>
  );
}

interface Props {
  entries: LedgerEntry[];
}

/** Wallet activity grouped by day, newest first. */
export function LedgerTimeline({ entries }: Props) {
  const { space } = useTheme();
  const { t, lang } = useTranslation();
  const reduceMotion = motion.useReducedMotion();

  const groups = useMemo(() => {
    const out: { key: string; label: string; items: LedgerEntry[] }[] = [];
    for (const entry of entries) {
      const key = dayKey(entry.createdAt);
      const last = out[out.length - 1];
      if (last && last.key === key) last.items.push(entry);
      else out.push({ key, label: dayLabel(entry.createdAt, lang, { today: t.wlToday, yesterday: t.wlYesterday }), items: [entry] });
    }
    return out;
  }, [entries, lang, t]);

  if (entries.length === 0) {
    return <EmptyState icon="clock" title={t.wlHistoryEmpty} message={t.wlHistoryEmptySub} />;
  }

  let index = 0;
  return (
    <View style={{ gap: space.lg }}>
      {groups.map((group) => (
        <View key={group.key}>
          <Text variant="label" tone="muted" accessibilityRole="header">
            {group.label}
          </Text>
          {group.items.map((entry) => (
            <Enter key={entry.id} index={index++} reduceMotion={reduceMotion}>
              <Row entry={entry} />
            </Enter>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  copy: { flex: 1, minWidth: 0, gap: 2 },
});
