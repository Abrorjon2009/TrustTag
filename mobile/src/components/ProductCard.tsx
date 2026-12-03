import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { Image } from 'expo-image';
import { Icon, motion, useTheme } from '../design';
import { Money, Text, usePress } from './ui';
import { Product } from '../types';
import { useTranslation } from '../locales/i18n';

const FALLBACK_IMAGE = 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=500';

interface ProductCardProps {
  product: Product;
  onPress: () => void;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
}

/** Feed card: square photo, price (boldest line), two-line title, "Seller · N sales". No box, no shadow. */
export const ProductCard: React.FC<ProductCardProps> = ({ product, onPress, isFavorite = false, onToggleFavorite }) => {
  const { colors, radii, space } = useTheme();
  const { t } = useTranslation();
  const press = usePress();
  const heartPress = usePress();

  const imageUrl = product.images?.[0] || FALLBACK_IMAGE;
  const sellerName = product.seller?.fullName || t.cardSellerFallback;
  const sales = t.cardSalesCount.replace('{n}', String(product.seller?.successfulSalesCount ?? 0));

  return (
    <Animated.View style={press.animatedStyle}>
      <Pressable
        onPress={onPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        accessibilityRole="button"
        accessibilityLabel={product.title}
      >
        <View style={[styles.photo, { borderRadius: radii.md, backgroundColor: colors.line }]}>
          <Image
            source={{ uri: imageUrl }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={motion.imageFade}
            accessibilityIgnoresInvertColors
          />
        </View>

        <View style={{ paddingTop: space.sm, gap: 2 }}>
          <Money amount={product.price} size="sm" animate={false} />
          <Text variant="body" numberOfLines={2}>
            {product.title}
          </Text>
          <Text variant="small" tone="muted" numberOfLines={1}>
            {`${sellerName} · ${sales}`}
          </Text>
        </View>
      </Pressable>

      {onToggleFavorite ? (
        <Animated.View style={[styles.heartWrap, heartPress.animatedStyle]}>
          <Pressable
            onPress={(e: any) => {
              e?.stopPropagation?.();
              onToggleFavorite();
            }}
            onPressIn={heartPress.onPressIn}
            onPressOut={heartPress.onPressOut}
            accessibilityRole="button"
            accessibilityState={{ selected: isFavorite }}
            accessibilityLabel={isFavorite ? t.favRemove : t.favAdd}
            style={styles.heartHit}
          >
            <View
              style={[
                styles.heartDisc,
                isFavorite
                  ? { backgroundColor: colors.ink }
                  : { backgroundColor: colors.surface, borderColor: colors.lineStrong, borderWidth: StyleSheet.hairlineWidth },
              ]}
            >
              <Icon
                name="heart"
                size={18}
                color={isFavorite ? colors.onInk : colors.ink}
                strokeWidth={isFavorite ? 2.4 : 1.8}
              />
            </View>
          </Pressable>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  photo: { width: '100%', aspectRatio: 1, overflow: 'hidden' },
  heartWrap: { position: 'absolute', top: 0, right: 0 },
  heartHit: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  heartDisc: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
});
