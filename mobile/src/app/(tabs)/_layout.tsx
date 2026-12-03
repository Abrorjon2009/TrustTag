import React from 'react';
import { StyleSheet, Text as RNText } from 'react-native';
import { Tabs } from 'expo-router';
import { fonts, useTheme } from '../../design';
import { TabIcon } from '../../components/TabIcon';
import { useTranslation } from '../../locales/i18n';
import { useAppModals } from '../../context/AppModalsContext';
import { useInbox } from '../../context/InboxContext';

export default function TabsLayout() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { openAddProduct } = useAppModals();
  const { unreadMessagesTotal, awaitingMe, heldTotal } = useInbox();

  const tradesLabel =
    unreadMessagesTotal > 0
      ? `${t.navTrades} (${unreadMessagesTotal})`
      : awaitingMe.length > 0
        ? `${t.navTrades}, ${t.actionStripTitle}`
        : t.navTrades;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.ink,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: [styles.tabBar, { backgroundColor: colors.surface, borderTopColor: colors.line }],
        tabBarLabel: ({ focused, color, children }) => (
          <RNText
            numberOfLines={1}
            style={[styles.label, { color, fontFamily: focused ? fonts.bodySemiBold : fonts.bodyMedium }]}
          >
            {children}
          </RNText>
        ),
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t.navHome,
          tabBarIcon: ({ focused }) => <TabIcon name="home" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="my-trades"
        options={{
          title: t.navTrades,
          tabBarAccessibilityLabel: tradesLabel,
          tabBarIcon: ({ focused }) => (
            <TabIcon
              name="chat"
              focused={focused}
              count={unreadMessagesTotal}
              mark={awaitingMe.length > 0 ? 'action' : 'none'}
            />
          ),
        }}
      />
      {/* Sotish is not a screen: the tab opens the add-product sheet. */}
      <Tabs.Screen
        name="sell"
        options={{
          title: t.tabSell,
          tabBarIcon: ({ focused }) => <TabIcon name="plus" focused={focused} />,
        }}
        listeners={{
          tabPress: (e) => {
            e.preventDefault();
            openAddProduct();
          },
        }}
      />
      <Tabs.Screen
        name="wallet"
        options={{
          title: t.tabWallet,
          tabBarIcon: ({ focused }) => (
            <TabIcon name="wallet" focused={focused} mark={heldTotal > 0 ? 'held' : 'none'} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t.tabProfile,
          tabBarIcon: ({ focused }) => <TabIcon name="user" focused={focused} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: { borderTopWidth: 1, elevation: 0, shadowOpacity: 0 },
  label: { fontSize: 11, lineHeight: 14 },
});
