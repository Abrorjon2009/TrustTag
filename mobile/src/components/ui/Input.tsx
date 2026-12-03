import React, { forwardRef, useState } from 'react';
import {
  StyleProp,
  StyleSheet,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { Icon, IconName, useTheme } from '../../design';
import { Text } from './Text';

export interface InputProps extends TextInputProps {
  label?: string;
  error?: string | null;
  hint?: string;
  icon?: IconName;
  /** Node at the right edge, e.g. an IconButton to show a password. */
  trailing?: React.ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
}

/** 48dp field: lineStrong border, ink on focus, danger with a message on error. */
export const Input = forwardRef<React.ComponentRef<typeof TextInput>, InputProps>(function Input(
  { label, error, hint, icon, trailing, containerStyle, style, onFocus, onBlur, editable = true, ...rest },
  ref,
) {
  const { colors, fonts, radii, space } = useTheme();
  const [focused, setFocused] = useState(false);
  const borderColor = error ? colors.danger : focused ? colors.ink : colors.lineStrong;

  return (
    <View style={[{ gap: space.xs }, containerStyle]}>
      {label ? (
        <Text variant="label" tone="muted">
          {label}
        </Text>
      ) : null}
      <View
        style={[
          styles.field,
          {
            borderColor,
            borderRadius: radii.md,
            backgroundColor: colors.surface,
            paddingHorizontal: space.md,
            gap: space.sm,
            opacity: editable ? 1 : 0.6,
          },
        ]}
      >
        {icon ? <Icon name={icon} size={20} color={colors.muted} /> : null}
        <TextInput
          ref={ref}
          editable={editable}
          placeholderTextColor={colors.muted}
          selectionColor={colors.plum}
          accessibilityLabel={rest.accessibilityLabel ?? label}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            styles.input,
            { color: colors.ink, fontFamily: fonts.body, fontSize: 16 },
            // Remove the browser focus ring; the border shows focus instead.
            { outlineStyle: 'none' } as object,
            style,
          ]}
          {...rest}
        />
        {trailing}
      </View>
      {error ? (
        <Text variant="small" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : hint ? (
        <Text variant="small" tone="muted">
          {hint}
        </Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  field: { minHeight: 48, flexDirection: 'row', alignItems: 'center', borderWidth: 1 },
  input: { flex: 1, minHeight: 46, paddingVertical: 0 },
});
