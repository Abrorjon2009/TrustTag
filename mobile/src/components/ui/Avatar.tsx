import React, { useState } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { motion, useTheme } from '../../design';
import { Text } from './Text';

export interface AvatarProps {
  name?: string | null;
  uri?: string | null;
  size?: number;
  style?: StyleProp<ViewStyle>;
}

function initials(name?: string | null): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0] ?? '';
  const last = parts.length > 1 ? parts[parts.length - 1][0] ?? '' : '';
  return (first + last).toUpperCase();
}

/** Round photo that fades in over a line-coloured circle; initials when there is no photo. */
export function Avatar({ name, uri, size = 40, style }: AvatarProps) {
  const { colors, fonts } = useTheme();
  const [failed, setFailed] = useState(false);
  const showImage = !!uri && !failed;
  return (
    <View
      style={[styles.base, { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.line }, style]}
      accessibilityLabel={name ?? undefined}
    >
      {showImage ? (
        <Image
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={motion.imageFade}
          onError={() => setFailed(true)}
        />
      ) : (
        <Text style={{ fontFamily: fonts.bodySemiBold, fontSize: Math.round(size * 0.38), lineHeight: Math.round(size * 0.5), color: colors.muted }}>
          {initials(name)}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
