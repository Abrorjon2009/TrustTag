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
