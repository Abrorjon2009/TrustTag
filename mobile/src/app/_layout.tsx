import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Stack } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { AuthProvider } from '../context/AuthContext';
import { LocationProvider } from '../context/LocationContext';
import { LanguageProvider } from '../locales/i18n';
import { ShopDataProvider } from '../context/ShopDataContext';
import { AppModalsProvider } from '../context/AppModalsContext';

// Completes a pending OAuth popup/redirect (web Google sign-in) as early as possible.
WebBrowser.maybeCompleteAuthSession();

const overlayRoute = {
  presentation: 'transparentModal',
  animation: 'none',
  contentStyle: { backgroundColor: 'transparent' },
} as const;

export default function RootLayout() {
  return (
    <LanguageProvider>
      <AuthProvider>
        <LocationProvider>
          <View style={styles.webDesktopBackground}>
            <View style={styles.mobilePhoneFrame}>
              <ShopDataProvider>
                <AppModalsProvider>
                  <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#FFFFFF' } }}>
                    <Stack.Screen name="(tabs)" />
                    {/* The screens below render their own RN Modal, so the route itself is a
                        see-through overlay that keeps the tabs visible underneath. */}
                    <Stack.Screen name="product/[id]" options={overlayRoute} />
                    <Stack.Screen name="seller/[id]" options={overlayRoute} />
                    <Stack.Screen name="trade/[id]" options={overlayRoute} />
                  </Stack>
                </AppModalsProvider>
              </ShopDataProvider>
            </View>
          </View>
        </LocationProvider>
      </AuthProvider>
    </LanguageProvider>
  );
}

const styles = StyleSheet.create({
  webDesktopBackground: {
    flex: 1,
    backgroundColor: Platform.OS === 'web' ? '#0B192C' : '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
    height: Platform.OS === 'web' ? ('100vh' as any) : '100%',
  },
  mobilePhoneFrame: {
    width: '100%',
    maxWidth: 440,
    height: '100%',
    maxHeight: Platform.OS === 'web' ? ('96vh' as any) : '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: Platform.OS === 'web' ? 32 : 0,
    overflow: 'hidden',
    borderWidth: Platform.OS === 'web' ? 6 : 0,
    borderColor: '#000000',
    elevation: 10,
  },
});
