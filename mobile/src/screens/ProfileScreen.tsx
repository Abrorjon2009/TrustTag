import React, { useCallback, useState } from 'react';
import { Linking, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect, useRouter } from 'expo-router';
import Constants from 'expo-constants';
import { Icon, useTheme } from '../design';
import { Header } from '../components/Header';
import {
  Avatar,
  Badge,
  Button,
  Divider,
  EmptyState,
  IconButton,
  ListRow,
  Screen,
  Sheet,
  Skeleton,
  Text,
  useToast,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useShopData } from '../context/ShopDataContext';
import { useAppModals } from '../context/AppModalsContext';
import { useInbox } from '../context/InboxContext';
import { useLocation } from '../context/LocationContext';
import { Language, useTranslation } from '../locales/i18n';
import { api } from '../api/client';

/** Each language is named in itself, so it stays findable whatever is selected. */
const LANGUAGES: { code: Language; name: string }[] = [
  { code: 'uz', name: 'Oʻzbekcha' },
  { code: 'ru', name: 'Русский' },
  { code: 'en', name: 'English' },
];

const BOT = (process.env.EXPO_PUBLIC_TELEGRAM_BOT_USERNAME || 'TrustTagUzAuthBot').replace(/^@/, '');

export function ProfileScreen() {
  const { colors, space } = useTheme();
  const { lang, setLang, t } = useTranslation();
  const router = useRouter();
  const toast = useToast();
  const { currentUser, logout } = useAuth();
  const { userProfileData, fetchUserProfile, myProducts, fetchMyProducts } = useShopData();
  const { openAuth, openWallet, openAdmin, openNotifications, openEditProfile, openLocationPicker } = useAppModals();
  const { unreadNotifications, unreadMessagesTotal } = useInbox();
  const { displayLocationName, selectedRegion } = useLocation();

  const [refreshing, setRefreshing] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    if (!currentUser) return;
    await Promise.all([fetchUserProfile(), fetchMyProducts()]);
  }, [currentUser, fetchUserProfile, fetchMyProducts]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  };

  const confirmDelete = async () => {
    setDeleting(true);
    try {
      await api.deleteAccount();
      setDeleteOpen(false);
      toast.show(t.pfDeleted, { tone: 'success' });
      logout();
    } catch (err: any) {
      const msg = String(err?.message || '');
      toast.show(/active/i.test(msg) ? t.pfDeleteBlocked : t.pfDeleteError, { tone: 'danger' });
    } finally {
      setDeleting(false);
    }
  };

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
          icon="user"
          title={t.pfGuestTitle}
          message={t.psGuestSubtitle}
          actionLabel={t.psLoginRegister}
          onAction={() => openAuth()}
        />
      </Screen>
    );
  }

  const profile = userProfileData && userProfileData.id === currentUser.id ? userProfileData : null;
  const tradeCount = (profile?.successfulSalesCount ?? 0) + (profile?.successfulBuysCount ?? 0);
  const memberYear = profile?.createdAt ? new Date(profile.createdAt).getFullYear() : null;
  const statLine = [
    t.pfTrades.replace('{n}', String(tradeCount)),
    memberYear ? t.pfMemberSince.replace('{y}', String(memberYear)) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const listingCount = Array.isArray(myProducts) ? myProducts.length : 0;
  const langName = LANGUAGES.find((l) => l.code === lang)?.name ?? '';
  const version = Constants.expoConfig?.version ?? '1.0.0';

  return (
    <Screen edges={['top']}>
      <StatusBar style="dark" />
      {header}
      <ScrollView
        contentContainerStyle={{ paddingTop: space.lg, paddingBottom: space.xxxl }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.muted} />}
      >
        {/* Identity: who you are and how much you've traded — no card, it sits on the paper. */}
        <View style={[styles.identity, { paddingHorizontal: space.lg, marginBottom: space.xl, gap: space.md }]}>
          <Avatar name={currentUser.fullName} uri={currentUser.avatarUrl} size={64} />
          <View style={styles.identityText}>
            <Text variant="title" accessibilityRole="header" numberOfLines={2}>
              {currentUser.fullName}
            </Text>
            {profile ? (
              <Text variant="small" tone="muted" style={{ marginTop: 2 }}>
                {statLine}
              </Text>
            ) : (
              <Skeleton width={160} height={14} style={{ marginTop: space.sm }} />
            )}
          </View>
          <IconButton icon="edit" accessibilityLabel={t.editProfile} onPress={() => openEditProfile()} />
        </View>

        <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line }}>
          <ListRow
            icon="package"
            title={t.profileMyListings}
            trailing={listingCount > 0 ? <Text variant="label" tone="muted">{listingCount}</Text> : undefined}
            onPress={() => router.navigate({ pathname: '/my-trades', params: { view: 'products' } })}
          />
          <Divider inset={56} />
          <ListRow
            icon="inbox"
            title={t.myTrades}
            trailing={unreadMessagesTotal > 0 ? <Badge count={unreadMessagesTotal} /> : undefined}
            onPress={() => router.navigate('/my-trades')}
          />
          <Divider inset={56} />
          <ListRow icon="wallet" title={t.tabWallet} onPress={() => openWallet()} />
          <Divider inset={56} />
          <ListRow
            icon="bell"
            title={t.hdrNotifications}
            trailing={unreadNotifications > 0 ? <Badge count={unreadNotifications} /> : undefined}
            onPress={() => openNotifications()}
          />
        </View>

        <View
          style={{
            marginTop: space.xl,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderColor: colors.line,
          }}
        >
          <ListRow icon="globe" title={t.pfLanguage} subtitle={langName} onPress={() => setLangOpen(true)} />
          <Divider inset={56} />
          <ListRow
            icon="pin"
            title={t.hdrLocation}
            subtitle={selectedRegion ? displayLocationName : t.pfLocationAll}
            onPress={() => openLocationPicker()}
          />
          <Divider inset={56} />
          <ListRow
            icon="info"
            title={t.pfHelp}
            subtitle={t.pfHelpSub}
            onPress={() => Linking.openURL(`https://t.me/${BOT}`)}
          />
          {currentUser.isAdmin ? (
            <>
              <Divider inset={56} />
              <ListRow icon="shield" title={t.hdrAdmin} onPress={() => openAdmin()} />
            </>
          ) : null}
        </View>

        <View
          style={{
            marginTop: space.xl,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderColor: colors.line,
          }}
        >
          <ListRow icon="logout" title={t.logout} destructive chevron={false} onPress={() => logout()} />
        </View>

        <View style={{ marginTop: space.xxl, paddingHorizontal: space.lg, gap: space.sm }}>
          <ListRow
            icon="trash"
            title={t.deleteAccount}
            destructive
            chevron={false}
            onPress={() => setDeleteOpen(true)}
            style={{ backgroundColor: 'transparent', paddingHorizontal: 0 }}
          />
          <Text variant="small" tone="muted">
            {`TrustTag · ${t.psVersion} ${version}`}
          </Text>
        </View>
      </ScrollView>

      <Sheet visible={langOpen} onClose={() => setLangOpen(false)} title={t.pfLanguage}>
        {LANGUAGES.map((l, i) => (
          <React.Fragment key={l.code}>
            {i > 0 ? <Divider /> : null}
            <ListRow
              title={l.name}
              chevron={false}
              trailing={l.code === lang ? <Icon name="check" size={20} color={colors.ink} /> : undefined}
              onPress={() => {
                setLang(l.code);
                setLangOpen(false);
              }}
              accessibilityLabel={l.name}
            />
          </React.Fragment>
        ))}
      </Sheet>

      <Sheet visible={deleteOpen} onClose={() => !deleting && setDeleteOpen(false)} title={t.pfDeleteTitle} dismissible={!deleting}>
        <Text variant="body" tone="muted" style={{ marginBottom: space.xl }}>
          {t.pfDeleteBody}
        </Text>
        <Button label={t.pfDeleteConfirm} variant="danger" fullWidth loading={deleting} onPress={confirmDelete} />
        <Button
          label={t.pfCancel}
          variant="quiet"
          fullWidth
          disabled={deleting}
          onPress={() => setDeleteOpen(false)}
          style={{ marginTop: space.sm }}
        />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center' },
  identityText: { flex: 1, minWidth: 0 },
});
