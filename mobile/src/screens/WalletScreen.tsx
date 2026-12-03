import React from 'react';
import { Text, View, SafeAreaView, ScrollView, TouchableOpacity } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { THEME } from '../theme';
import { formatPrice } from '../utils/formatters';
import { Header } from '../components/Header';
import { useAuth } from '../context/AuthContext';
import { useAppModals } from '../context/AppModalsContext';
import { useTranslation } from '../locales/i18n';
import { styles } from './screenStyles';

export function WalletScreen() {
  const { currentUser } = useAuth();
  const { t } = useTranslation();
  const { openAuth, openWallet, openLocationPicker, openAdmin, openNotifications } = useAppModals();

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />

      <Header
        onOpenLocationPicker={() => openLocationPicker()}
        onOpenWallet={() => openWallet()}
        onOpenAdmin={() => openAdmin()}
        onOpenNotifications={() => openNotifications()}
        onOpenChats={() => router.navigate({ pathname: '/my-trades', params: { view: 'chats' } })}
        onOpenAuth={() => openAuth()}
      />

      <ScrollView style={styles.tabViewContainer} showsVerticalScrollIndicator={false}>
        <Text style={styles.screenTitle}>{t.wsTitle}</Text>
        <Text style={styles.screenSubtitle}>{t.wsSubtitle}</Text>

        {/* Balance Summary Card */}
        <View style={[styles.balanceCardInline]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View>
              <Text style={styles.balanceInlineLabel}>{t.wsAvailable}</Text>
              <Text style={styles.balanceInlineAmount}>
                {formatPrice(currentUser?.wallet?.availableBalance || 0)}
              </Text>
            </View>
            <View style={styles.vaultShieldIcon}>
              <Ionicons name="shield-checkmark" size={26} color="#FFFFFF" />
            </View>
          </View>

          <View style={styles.balanceInlineDivider} />

          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <View>
              <Text style={styles.balanceSubLabel}>{t.wsSafeHold}</Text>
              <Text style={styles.balanceSubVal}>
                {formatPrice(currentUser?.wallet?.safeHoldBalance || 0)}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.balanceSubLabel}>{t.wsFrozen}</Text>
              <Text style={[styles.balanceSubVal, { color: THEME.colors.alertRed }]}>
                {formatPrice(currentUser?.wallet?.frozenBalance || 0)}
              </Text>
            </View>
          </View>
        </View>

        {/* Quick Wallet Action Buttons */}
        <View style={styles.walletActionRow}>
          <TouchableOpacity
            style={[styles.walletActionBtn, { backgroundColor: THEME.colors.primary }]}
            onPress={() => openWallet()}
          >
            <Ionicons name="add-circle-outline" size={18} color="#FFFFFF" />
            <Text style={styles.walletActionBtnText}>{t.wsTopUp}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.walletActionBtn, { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: THEME.colors.primary }]}
            onPress={() => openWallet()}
          >
            <Ionicons name="card-outline" size={18} color={THEME.colors.primary} />
            <Text style={[styles.walletActionBtnText, { color: THEME.colors.primary }]}>{t.wsWithdraw}</Text>
          </TouchableOpacity>
        </View>

        {/* Security Guarantee Box */}
        <View style={styles.walletSecurityBox}>
          <Ionicons name="lock-closed" size={20} color={THEME.colors.safeGreen} />
          <View style={{ flex: 1, marginLeft: 10 }}>
            <Text style={styles.walletSecurityTitle}>{t.wsSecurityTitle}</Text>
            <Text style={styles.walletSecurityDesc}>{t.wsSecurityDesc}</Text>
          </View>
        </View>

        {/* Open Full Ledger Button */}
        <TouchableOpacity
          style={styles.openWalletLargeBtn}
          onPress={() => openWallet()}
        >
          <Ionicons name="receipt-outline" size={22} color="#FFF" />
          <Text style={styles.openWalletLargeText}>{t.wsHistoryTitle}</Text>
          <Text style={styles.openWalletSub}>{t.wsHistorySub}</Text>
        </TouchableOpacity>

        <View style={{ height: 100 }} />
      </ScrollView>
    </SafeAreaView>
  );
}
