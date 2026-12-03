import React from 'react';
import { StyleProp, StyleSheet, TouchableOpacity, View, ViewStyle } from 'react-native';
import { THEME } from '../../theme';

interface CardProps {
  children: React.ReactNode;
  /** Makes the whole card pressable. */
  onPress?: () => void;
  padded?: boolean;
  elevated?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function Card({ children, onPress, padded = true, elevated = true, style, testID }: CardProps) {
  const cardStyle = [styles.card, padded && styles.padded, elevated && THEME.shadows.card, style];
  if (onPress) {
    return (
      <TouchableOpacity testID={testID} activeOpacity={0.85} onPress={onPress} style={cardStyle}>
        {children}
      </TouchableOpacity>
    );
  }
  return (
    <View testID={testID} style={cardStyle}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: THEME.colors.card,
    borderRadius: THEME.borderRadius.lg,
    borderWidth: 1,
    borderColor: THEME.colors.borderSubtle,
  },
  padded: { padding: THEME.spacing.lg },
});
