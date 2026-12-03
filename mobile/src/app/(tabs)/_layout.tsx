import React from 'react';
import { ColorValue, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { THEME } from '../../theme';
import { useTranslation } from '../../locales/i18n';
import { useAppModals } from '../../context/AppModalsContext';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

function tabIcon(active: IconName, inactive: IconName) {
  // eslint-disable-next-line react/display-name
  return ({ focused, color }: { focused: boolean; color: ColorValue }) => (
    <Ionicons name={focused ? active : inactive} size={22} color={color as string} />
  );
}

// The center "Sell" slot is not a screen: it opens the AddProduct modal.
function SellTabButton({ label }: { label: string }) {
  const { openAddProduct } = useAppModals();
  return (
    <TouchableOpacity
      style={styles.centerTabItem}
      onPress={openAddProduct}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <View style={styles.centerPostPill}>
        <Ionicons name="add" size={26} color="#FFFFFF" />
      </View>
      <Text style={styles.centerTabLabel}>{label}</Text>
    </TouchableOpacity>
  );
}

export default function TabsLayout() {
  const { t } = useTranslation();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: THEME.colors.primary,
        tabBarInactiveTintColor: THEME.colors.textSecondary,
        tabBarStyle: styles.tabBar,
        tabBarLabelStyle: styles.tabLabel,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: t.tabMarket, tabBarIcon: tabIcon('storefront', 'storefront-outline') }}
      />
      <Tabs.Screen
        name="my-trades"
        options={{ title: t.tabChats, tabBarIcon: tabIcon('chatbubbles', 'chatbubbles-outline') }}
      />
      <Tabs.Screen
        name="sell"
        options={{
          title: t.tabSell,
          tabBarButton: () => <SellTabButton label={t.tabSell} />,
        }}
      />
      <Tabs.Screen
        name="wallet"
        options={{ title: t.tabWallet, tabBarIcon: tabIcon('wallet', 'wallet-outline') }}
      />
      <Tabs.Screen
        name="profile"
        options={{ title: t.tabProfile, tabBarIcon: tabIcon('person', 'person-outline') }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  centerTabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -14,
  },
  centerPostPill: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: THEME.colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: THEME.colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 5,
  },
  centerTabLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: THEME.colors.textDark,
    marginTop: 2,
  },
});
