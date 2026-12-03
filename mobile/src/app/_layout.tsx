import React, { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Stack } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Piazzolla_400Regular } from '@expo-google-fonts/piazzolla/400Regular';
import { Piazzolla_600SemiBold } from '@expo-google-fonts/piazzolla/600SemiBold';
import { Piazzolla_700Bold } from '@expo-google-fonts/piazzolla/700Bold';
import { palettes, fonts } from '../design/tokens';
import { AuthProvider } from '../context/AuthContext';
import { LocationProvider } from '../context/LocationContext';
import { LanguageProvider } from '../locales/i18n';
import { ShopDataProvider } from '../context/ShopDataContext';
import { InboxProvider } from '../context/InboxContext';
import { AppModalsProvider } from '../context/AppModalsContext';
import { ToastProvider } from '../components/ui';

// Completes a pending OAuth popup/redirect (web Google sign-in) as early as possible.
WebBrowser.maybeCompleteAuthSession();

// Keep the splash up until the fonts are ready, so text never flashes in a fallback face.
SplashScreen.preventAutoHideAsync().catch(() => {});

// Golos Text is loaded from assets/fonts: those copies are patched to map U+02BB
// (the Uzbek okina in oʻ/gʻ) to Golos's own quote glyph (scripts/patch-golos-font.py).
const FONT_SOURCES = {
  [fonts.body]: require('../../assets/fonts/GolosText_400Regular.ttf'),
  [fonts.bodyMedium]: require('../../assets/fonts/GolosText_500Medium.ttf'),
  [fonts.bodySemiBold]: require('../../assets/fonts/GolosText_600SemiBold.ttf'),
  [fonts.bodyBold]: require('../../assets/fonts/GolosText_700Bold.ttf'),
  [fonts.display]: Piazzolla_400Regular,
  [fonts.displaySemiBold]: Piazzolla_600SemiBold,
  [fonts.displayBold]: Piazzolla_700Bold,
};

const colors = palettes.light;

const overlayRoute = {
  presentation: 'transparentModal',
  animation: 'none',
  contentStyle: { backgroundColor: 'transparent' },
} as const;

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(FONT_SOURCES);

  useEffect(() => {
    if (fontsLoaded || fontError) SplashScreen.hideAsync().catch(() => {});
  }, [fontsLoaded, fontError]);

  // On a font error we still render, with the system font as fallback.
  if (!fontsLoaded && !fontError) return null;

  return (
    <GestureHandlerRootView style={styles.root}>
      <LanguageProvider>
        <AuthProvider>
          <LocationProvider>
            <View style={styles.webDesktopBackground}>
              <View style={styles.mobilePhoneFrame}>
                <ShopDataProvider>
                  <ToastProvider>
                  <InboxProvider>
                  <AppModalsProvider>
                    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.paper } }}>
                      <Stack.Screen name="(tabs)" />
                      {/* The screens below render their own RN Modal, so the route itself is a
                          see-through overlay that keeps the tabs visible underneath. */}
                      <Stack.Screen name="product/[id]" options={overlayRoute} />
                      <Stack.Screen name="seller/[id]" options={overlayRoute} />
                      <Stack.Screen name="trade/[id]" options={overlayRoute} />
                      <Stack.Screen name="dev-ui" />
                    </Stack>
                  </AppModalsProvider>
                  </InboxProvider>
                  </ToastProvider>
                </ShopDataProvider>
              </View>
            </View>
          </LocationProvider>
        </AuthProvider>
      </LanguageProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  webDesktopBackground: {
    flex: 1,
    backgroundColor: Platform.OS === 'web' ? colors.backdrop : colors.paper,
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
    backgroundColor: colors.paper,
    borderRadius: Platform.OS === 'web' ? 28 : 0,
    overflow: 'hidden',
    // A hairline frame on desktop web; no shadow, no device bezel.
    borderWidth: Platform.OS === 'web' ? 1 : 0,
    borderColor: colors.lineStrong,
  },
});
