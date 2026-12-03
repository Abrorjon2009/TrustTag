import React from 'react';
import { StyleProp, StyleSheet, ViewStyle } from 'react-native';
import { Edge, SafeAreaView } from 'react-native-safe-area-context';
import { THEME } from '../../theme';

interface ScreenProps {
  children: React.ReactNode;
  /** Safe-area edges to pad. Tab screens skip 'bottom' because the tab bar handles it. */
  edges?: Edge[];
  background?: string;
  style?: StyleProp<ViewStyle>;
}

export function Screen({ children, edges = ['top'], background = THEME.colors.background, style }: ScreenProps) {
  return (
    <SafeAreaView edges={edges} style={[styles.root, { backgroundColor: background }, style]}>
      {children}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
