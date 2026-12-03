import React from 'react';
import { StyleProp, View, ViewProps, ViewStyle } from 'react-native';
import { useTheme } from '../../design';

interface CardProps extends ViewProps {
  children: React.ReactNode;
  /** Inner padding; 0 for cards that hold ListRows edge to edge. */
  padding?: number;
  style?: StyleProp<ViewStyle>;
}

/** A flat surface block with a 1px line border. No shadow. */
export function Card({ children, padding, style, ...rest }: CardProps) {
  const { colors, radii, space } = useTheme();
  return (
    <View
      {...rest}
      style={[
        {
          backgroundColor: colors.surface,
          borderRadius: radii.lg,
          borderWidth: 1,
          borderColor: colors.line,
          padding: padding ?? space.lg,
          overflow: 'hidden',
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}
