import React from 'react';
import { View, StyleSheet, Platform } from 'react-native';

/**
 * Keeps full-screen modals constrained to the 440px mobile phone frame on Web desktop,
 * while rendering full-screen on native iOS/Android.
 */
export const WebModalFrame: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  if (Platform.OS !== 'web') {
    return <View style={styles.nativeContainer}>{children}</View>;
  }
  return (
    <View style={styles.webBackdrop}>
      <View style={styles.webPhoneFrame}>{children}</View>
    </View>
  );
};

const styles = StyleSheet.create({
  nativeContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  webBackdrop: {
    flex: 1,
    backgroundColor: '#0B192C',
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
    height: '100%',
  },
  webPhoneFrame: {
    width: '100%',
    maxWidth: 440,
    height: '100%',
    maxHeight: '96vh' as any,
    backgroundColor: '#FFFFFF',
    borderRadius: 32,
    overflow: 'hidden',
    borderWidth: 6,
    borderColor: '#000000',
  },
});
