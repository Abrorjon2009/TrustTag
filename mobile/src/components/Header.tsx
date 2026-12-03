import React from 'react';
import { Pressable, StyleSheet, Text as RNText, View } from 'react-native';
import { router } from 'expo-router';
import { Icon, useTheme } from '../design';
import { Avatar, Badge, IconButton, Text } from './ui';
import { useAuth } from '../context/AuthContext';
import { useLocation } from '../context/LocationContext';
import { useInbox } from '../context/InboxContext';
import { useTranslation } from '../locales/i18n';

interface HeaderProps {
  /** Screen title; without it the TrustTag wordmark is shown. */
  title?: string;
  onOpenNotifications: () => void;
  /** Shows the region chip (marketplace only). */
  onOpenLocationPicker?: () => void;
  onOpenAdmin?: () => void;
  onOpenAuth?: () => void;
  /** Extra action placed before the bell. */
  right?: React.ReactNode;
}

/** Slim top bar: wordmark or title on the left, bell with unread count and the account on the right. */
export function Header({ title, onOpenNotifications, onOpenLocationPicker, onOpenAdmin, onOpenAuth, right }: HeaderProps) {
  const { colors, type, space, radii } = useTheme();
  const { currentUser } = useAuth();
  const { displayLocationName } = useLocation();
  const { unreadNotifications } = useInbox();
  const { t } = useTranslation();

  const shortLocation = displayLocationName
    ? displayLocationName.split('•')[0].trim().replace(/ City| Viloyati| Viloyat/g, '')
    : t.allUzbekistan;

  return (
    <View style={[styles.bar, { backgroundColor: colors.paper, paddingHorizontal: space.lg }]}>
      <View style={styles.left}>
        {title ? (
          <Text variant="heading" numberOfLines={1}>
            {title}
          </Text>
        ) : (
          <RNText style={[type.wordmark, { color: colors.ink }]} accessibilityRole="header">
            TrustTag
          </RNText>
        )}
        {onOpenLocationPicker ? (
          <Pressable
            onPress={onOpenLocationPicker}
            accessibilityRole="button"
            accessibilityLabel={`${t.hdrLocation}: ${shortLocation}`}
            hitSlop={8}
            style={[styles.location, { borderRadius: radii.pill, gap: space.xs }]}
          >
            <Icon name="pin" size={14} color={colors.muted} />
            <Text variant="small" tone="muted" numberOfLines={1} style={styles.locationText}>
              {shortLocation}
            </Text>
            <Icon name="chevron-down" size={14} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>

      <View style={styles.right}>
        {right}
        {currentUser?.isAdmin && onOpenAdmin ? (
          <IconButton icon="shield" accessibilityLabel={t.hdrAdmin} onPress={onOpenAdmin} iconSize={22} />
        ) : null}
        <View>
          <IconButton
            icon="bell"
            accessibilityLabel={
              unreadNotifications > 0 ? `${t.hdrNotifications} (${unreadNotifications})` : t.hdrNotifications
            }
            onPress={onOpenNotifications}
            iconSize={22}
          />
          <Badge count={unreadNotifications} max={9} style={styles.bellBadge} />
        </View>
        {currentUser ? (
          <Pressable
            onPress={() => router.navigate('/profile')}
            accessibilityRole="button"
            accessibilityLabel={currentUser.fullName || t.tabProfile}
            hitSlop={4}
            style={styles.avatar}
          >
            <Avatar name={currentUser.fullName} uri={currentUser.avatarUrl ?? undefined} size={32} />
          </Pressable>
        ) : onOpenAuth ? (
          <Pressable
            onPress={onOpenAuth}
            accessibilityRole="button"
            style={[styles.signIn, { backgroundColor: colors.ink, borderRadius: radii.pill, marginLeft: space.xs }]}
          >
            <Text variant="label" tone="onInk">
              {t.signInBtn}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  left: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 },
  location: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, flexShrink: 1 },
  locationText: { maxWidth: 110 },
  right: { flexDirection: 'row', alignItems: 'center' },
  bellBadge: { position: 'absolute', top: 6, right: 6 },
  avatar: { width: 40, height: 48, alignItems: 'center', justifyContent: 'center', marginLeft: 2 },
  signIn: { paddingHorizontal: 14, height: 34, alignItems: 'center', justifyContent: 'center' },
});
