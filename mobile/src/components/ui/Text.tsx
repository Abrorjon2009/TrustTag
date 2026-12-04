import React from 'react';
import { Text as RNText, TextProps as RNTextProps } from 'react-native';
import { useTheme } from '../../design';
import type { Theme } from '../../design';

export type TextVariant = 'title' | 'heading' | 'amount' | 'price' | 'body' | 'bodyStrong' | 'label' | 'small' | 'tab';
export type TextTone = 'ink' | 'muted' | 'plum' | 'success' | 'danger' | 'onInk' | 'onSaffron' | 'onPlum' | 'plumSoft';

export interface TextProps extends RNTextProps {
  variant?: TextVariant;
  tone?: TextTone;
  align?: 'left' | 'center' | 'right';
}

const VARIANT_STYLE = {
  title: 'title',
  heading: 'heading',
  amount: 'money',
  price: 'price',
  body: 'body',
  bodyStrong: 'bodyStrong',
  label: 'label',
  small: 'small',
  tab: 'tab',
} as const satisfies Record<TextVariant, keyof Theme['type']>;

/** The only text component screens should use. Fonts are per-weight families: never set fontWeight. */
export function Text({ variant = 'body', tone = 'ink', align, style, ...rest }: TextProps) {
  const { type, colors } = useTheme();
  return (
    <RNText
      {...rest}
      style={[type[VARIANT_STYLE[variant]], { color: colors[tone] }, align ? { textAlign: align } : null, style]}
    />
  );
}
