import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect } from 'expo-router';
import { useTheme } from '../design';
import { Header } from '../components/Header';
import { EmptyState, Screen, Skeleton, Text } from '../components/ui';
import { PaymentModal } from '../components/PaymentModal';
import { VaultCard } from '../components/wallet/VaultCard';
import { LedgerTimeline } from '../components/wallet/LedgerTimeline';
import { WithdrawSheet } from '../components/wallet/WithdrawSheet';
import { TopupSheet } from '../components/wallet/TopupSheet';
import { useAuth } from '../context/AuthContext';
import { useShopData } from '../context/ShopDataContext';
import { useAppModals } from '../context/AppModalsContext';
import { useTranslation } from '../locales/i18n';
import { api } from '../api/client';
import type { LedgerEntry, Wallet } from '../types';

interface WalletData {
  wallet: Wallet;
  buyerLockedTotal: number;
  sellerIncomingTotal: number;
  transactions: LedgerEntry[];
}

export function WalletScreen() {
  const { colors, space, radii } = useTheme();
  const { t } = useTranslation();
  const { currentUser, refreshCurrentUser } = useAuth();
  const { userTrades, fetchUserTrades } = useShopData();
  const { openAuth, openAdmin, openNotifications, openTrade } = useAppModals();

  const [data, setData] = useState<WalletData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [canTopup, setCanTopup] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [topupOpen, setTopupOpen] = useState(false);
  const [payAmount, setPayAmount] = useState<number | null>(null);

  const userId = currentUser?.id;

  const loadWallet = useCallback(async () => {
    if (!userId) return;
    try {
      const res = await api.getWallet(userId);
      setData({
        wallet: res.wallet,
        buyerLockedTotal: Number(res.buyerLockedTotal) || 0,
        sellerIncomingTotal: Number(res.sellerIncomingTotal) || 0,
        transactions: Array.isArray(res.transactions) ? res.transactions : [],
      });
    } catch {
      // Shown as the retry state below.
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    api
      .getPaymentMethods()
      .then((m) => setCanTopup(Boolean(m.sandboxTopup || m.payme || m.click)))
      .catch(() => setCanTopup(false));
  }, []);

  useEffect(() => {
    if (!userId) {
      setData(null);
      setLoading(false);
    } else {
      setLoading(true);
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      loadWallet();
      fetchUserTrades();
    }, [userId, loadWallet, fetchUserTrades]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([loadWallet(), refreshCurrentUser(), fetchUserTrades()]);
    setRefreshing(false);
  }, [loadWallet, refreshCurrentUser, fetchUserTrades]);

  const afterMoneyMoved = useCallback(() => {
    loadWallet();
    refreshCurrentUser();
  }, [loadWallet, refreshCurrentUser]);

  const { paid, incoming } = useMemo(() => {
    const held = userTrades.filter((tr) => tr.status === 'MONEY_IN_SAFE_HOLD');
    return {
      paid: held.filter((tr) => tr.buyerId === userId),
      incoming: held.filter((tr) => tr.sellerId === userId),
    };
  }, [userTrades, userId]);

  const header = (
    <Header
      onOpenAdmin={() => openAdmin()}
      onOpenNotifications={() => openNotifications()}
      onOpenAuth={() => openAuth()}
    />
  );

  if (!currentUser) {
    return (
      <Screen edges={['top']}>
        <StatusBar style="dark" />
        {header}
        <EmptyState
          icon="lock"
          title={t.wlSignedOutTitle}
          message={t.wlSignedOutSub}
          actionLabel={t.signInBtn}
          onAction={() => openAuth()}
        />
      </Screen>
    );
  }

  let body: React.ReactNode;
  if (loading && !data) {
    body = (
      <View style={{ gap: space.md }}>
        <Skeleton height={200} radius={radii.xl} />
        <Skeleton height={56} radius={radii.xl} />
        <Skeleton width="40%" height={14} style={{ marginTop: space.lg }} />
        <Skeleton height={48} radius={radii.md} />
        <Skeleton height={48} radius={radii.md} />
      </View>
    );
  } else if (!data) {
    body = (
      <EmptyState
        icon="clock"
        title={t.wlLoadError}
        actionLabel={t.wlRetry}
        onAction={() => {
          setLoading(true);
          loadWallet();
        }}
      />
    );
  } else {
    body = (
      <>
        <VaultCard
          wallet={data.wallet}
          heldTotal={data.buyerLockedTotal + data.sellerIncomingTotal}
          paid={paid}
          incoming={incoming}
          canTopup={canTopup}
          onTopup={() => setTopupOpen(true)}
          onWithdraw={() => setWithdrawOpen(true)}
          onOpenTrade={(id) => openTrade(id)}
        />
        <Text variant="label" tone="muted" style={{ marginTop: space.xxl, marginBottom: space.md }}>
          {t.wlHistory}
        </Text>
        <LedgerTimeline entries={data.transactions} />
      </>
    );
  }

  return (
    <Screen edges={['top']}>
      <StatusBar style="dark" />
      {header}
      <ScrollView
        contentContainerStyle={[styles.content, { padding: space.lg, paddingBottom: space.xxxl }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.ink} colors={[colors.ink]} />
        }
      >
        <Text variant="title" accessibilityRole="header" style={{ marginBottom: space.lg }}>
          {t.tabWallet}
        </Text>
        {body}
      </ScrollView>

      {data ? (
        <WithdrawSheet
          visible={withdrawOpen}
          userId={currentUser.id}
          available={data.wallet.availableBalance}
          onClose={() => setWithdrawOpen(false)}
          onDone={afterMoneyMoved}
        />
      ) : null}
      <TopupSheet
        visible={topupOpen}
        onClose={() => setTopupOpen(false)}
        onContinue={(amount) => {
          setTopupOpen(false);
          setPayAmount(amount);
        }}
      />
      {payAmount !== null ? (
        <PaymentModal
          visible
          amount={payAmount}
          onClose={() => setPayAmount(null)}
          onPaymentSuccess={afterMoneyMoved}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: 640, alignSelf: 'center' },
});
