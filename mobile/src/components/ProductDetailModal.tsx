import React, { useEffect, useState } from 'react';
import {
  Alert,
  Linking,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Product } from '../types';
import { useAuth } from '../context/AuthContext';
import { useShopData } from '../context/ShopDataContext';
import { useTranslation } from '../locales/i18n';
import { Icon, IconName, motion, useTheme } from '../design';
import { formatUzs } from '../utils/formatters';
import { Avatar, Button, IconButton, Input, Money, Sheet, Text, usePress } from './ui';
import { WebModalFrame } from './WebModalFrame';

interface ProductDetailModalProps {
  product: Product | null;
  visible: boolean;
  onClose: () => void;
  onStartTrade: (product: Product, agreedPrice: number) => void;
  onOpenSellerProfile?: (sellerId: string) => void;
  onRequireAuth?: () => void;
}

type T = ReturnType<typeof useTranslation>['t'];

function conditionLabel(t: T, condition: Product['condition']): string | null {
  switch (condition) {
    case 'BRAND_NEW': return t.conditionNew;
    case 'LIKE_NEW': return t.conditionLikeNew;
    case 'USED_GOOD': return t.conditionUsedGood;
    case 'USED_FAIR': return t.conditionFair;
    case 'FOR_PARTS': return t.conditionParts;
    default: return null;
  }
}

function pricingLabel(t: T, pricingType: Product['pricingType']): string {
  if (pricingType === 'NEGOTIABLE') return t.negotiable;
  if (pricingType === 'TRADE_SWAP') return t.tradeSwap;
  return t.fixedPrice;
}

function scopeLabel(t: T, product: Product): string | null {
  if (product.deliveryScope === 'WHOLE_COUNTRY') return t.pdScopeCountry;
  if (product.deliveryScope === 'ONLINE_ONLY') return t.pdScopeOnline;
  if (product.deliveryScope === 'CUSTOM') {
    const places = (product.deliveryReach ?? [])
      .map((r) => r.city?.name || r.district?.name || r.region?.name)
      .filter(Boolean);
    return places.length ? `${t.pdScopeCustom}: ${places.join(', ')}` : t.pdScopeCustom;
  }
  return null;
}

function payerLabel(t: T, payer: Product['deliveryPayer']): string | null {
  if (payer === 'FREE_DELIVERY') return t.pdPayerFree;
  if (payer === 'BUYER_PAYS') return t.pdPayerBuyer;
  if (payer === 'NEGOTIABLE') return t.pdPayerNegotiable;
  return null;
}

const METHOD_KEYS: Record<string, keyof T> = {
  IN_PERSON_MEETUP: 'pdMethodMeetup',
  COURIER: 'pdMethodCourier',
  POST_MAIL: 'pdMethodPost',
  ONLINE_DELIVERY: 'pdMethodOnline',
};

/** One plain line with a leading icon (spec: "plain lines with icons"). */
function FactLine({ icon, text }: { icon: IconName; text: string }) {
  const { colors, space } = useTheme();
  return (
    <View style={[styles.factLine, { gap: space.md }]}>
      <Icon name={icon} size={20} color={colors.muted} />
      <Text variant="body" style={styles.flex}>{text}</Text>
    </View>
  );
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  product,
  visible,
  onClose,
  onStartTrade,
  onOpenSellerProfile,
  onRequireAuth,
}) => {
  const { currentUser } = useAuth();
  const { favoriteProductIds, toggleFavorite } = useShopData();
  const { t } = useTranslation();
  const { colors, fonts, space, radii } = useTheme();
  const insets = useSafeAreaInsets();
  const sellerPress = usePress();
  const heartPress = usePress();

  const [photoIndex, setPhotoIndex] = useState(0);
  const [galleryWidth, setGalleryWidth] = useState(0);
  const [priceSheetOpen, setPriceSheetOpen] = useState(false);
  const [priceInput, setPriceInput] = useState('');

  useEffect(() => {
    setPhotoIndex(0);
    setPriceSheetOpen(false);
  }, [visible, product?.id]);

  if (!visible || !product) return null;

  const images = (product.images ?? []).filter(Boolean);
  const isOwn = !!currentUser && currentUser.id === product.sellerId;
  const isFavorite = favoriteProductIds.includes(product.id);
  const seller = product.seller;

  const handleFavorite = () => {
    if (!currentUser) {
      onRequireAuth?.();
      return;
    }
    toggleFavorite(product.id);
  };

  const handleBuy = () => {
    if (!currentUser) {
      onRequireAuth?.();
      return;
    }
    if (isOwn) {
      Alert.alert(t.pdOwnTitle, t.pdOwnMessage);
      return;
    }
    setPriceInput(String(Math.round(product.price)));
    setPriceSheetOpen(true);
  };

  const handleConfirm = () => {
    const parsed = parseFloat(priceInput.replace(/[^\d.]/g, ''));
    const finalPrice = !isNaN(parsed) && parsed > 0 ? parsed : product.price;
    setPriceSheetOpen(false);
    onStartTrade(product, finalPrice);
  };

  const handleCall = () => {
    const phone = seller?.phoneNumber;
    if (!phone) {
      Alert.alert(t.pdContactHiddenTitle, t.pdPhoneHidden);
      return;
    }
    Linking.openURL(`tel:${phone}`).catch(() => Alert.alert(t.pdCall, phone));
  };

  const handleEmail = () => {
    const email = seller?.email;
    if (!email) {
      Alert.alert(t.pdContactHiddenTitle, t.pdEmailHidden);
      return;
    }
    Linking.openURL(`mailto:${email}?subject=${encodeURIComponent(product.title)}`).catch(() =>
      Alert.alert(t.pdEmail, email),
    );
  };

  const onGalleryScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!galleryWidth) return;
    setPhotoIndex(Math.round(e.nativeEvent.contentOffset.x / galleryWidth));
  };

  const place = [product.itemCity?.name, product.itemDistrict?.name, product.itemRegion?.name]
    .filter(Boolean)
    .join(', ');
  const condition = product.productType === 'ONLINE' ? t.pdOnlineProduct : conditionLabel(t, product.condition);
  const scope = scopeLabel(t, product);
  const payer = payerLabel(t, product.deliveryPayer);
  const methods = (product.deliveryMethods ?? [])
    .map((m) => (METHOD_KEYS[m] ? (t[METHOD_KEYS[m]] as string) : null))
    .filter(Boolean)
    .join(' · ');

  const sinceYear = seller?.createdAt ? new Date(seller.createdAt).getFullYear() : null;
  const sellerMeta = [
    t.cardSalesCount.replace('{n}', String(seller?.successfulSalesCount ?? 0)),
    sinceYear ? t.pdMemberSince.replace('{y}', String(sinceYear)) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const showPhone = product.showPhone !== false && !!seller?.phoneNumber;
  const showEmail = product.showEmail !== false && !!seller?.email;

  return (
    <Modal visible animationType="slide" transparent={false} onRequestClose={onClose}>
      <WebModalFrame>
        <View style={[styles.flex, { backgroundColor: colors.paper }]}>
          {/* Top bar */}
          <View
            style={[
              styles.topBar,
              { paddingTop: insets.top + space.xs, paddingHorizontal: space.sm, backgroundColor: colors.paper },
            ]}
          >
            <IconButton icon="arrow-left" accessibilityLabel={t.uiClose} onPress={onClose} />
            <Pressable
              onPress={handleFavorite}
              onPressIn={heartPress.onPressIn}
              onPressOut={heartPress.onPressOut}
              accessibilityRole="button"
              accessibilityLabel={isFavorite ? t.favRemove : t.favAdd}
              accessibilityState={{ selected: isFavorite }}
              style={styles.heartHit}
            >
              <Animated.View
                style={[
                  styles.heartDisc,
                  isFavorite
                    ? { backgroundColor: colors.ink }
                    : { backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.lineStrong },
                  heartPress.animatedStyle,
                ]}
              >
                <Icon
                  name="heart"
                  size={18}
                  color={isFavorite ? colors.onInk : colors.ink}
                  strokeWidth={isFavorite ? 2.4 : 1.8}
                />
              </Animated.View>
            </Pressable>
          </View>

          <ScrollView style={styles.flex} contentContainerStyle={{ paddingBottom: space.xxxl }} showsVerticalScrollIndicator={false}>
            {/* Gallery: full-bleed, swipeable */}
            <View onLayout={(e) => setGalleryWidth(e.nativeEvent.layout.width)} style={styles.gallery}>
              {images.length === 0 ? (
                <View style={[styles.galleryEmpty, { backgroundColor: colors.surface }]}>
                  <Icon name="image" size={40} color={colors.muted} />
                </View>
              ) : galleryWidth > 0 ? (
                <ScrollView
                  horizontal
                  pagingEnabled
                  showsHorizontalScrollIndicator={false}
                  onMomentumScrollEnd={onGalleryScrollEnd}
                  onScroll={onGalleryScrollEnd}
                  scrollEventThrottle={64}
                  accessibilityLabel={t.pdPhotoCount
                    .replace('{i}', String(photoIndex + 1))
                    .replace('{n}', String(images.length))}
                >
                  {images.map((uri, i) => (
                    <Image
                      key={`${uri}-${i}`}
                      source={{ uri }}
                      style={{ width: galleryWidth, height: '100%', backgroundColor: colors.surface }}
                      contentFit="cover"
                      transition={motion.imageFade}
                    />
                  ))}
                </ScrollView>
              ) : null}
              {images.length > 1 ? (
                <View style={[styles.indicator, { left: space.lg, right: space.lg, bottom: space.md, gap: space.xs }]}>
                  {images.map((_, i) => (
                    <View
                      key={i}
                      style={[
                        styles.indicatorSeg,
                        { backgroundColor: i === photoIndex ? colors.onInk : 'rgba(255,255,255,0.45)' },
                      ]}
                    />
                  ))}
                </View>
              ) : null}
            </View>

            {/* Price + title */}
            <View style={{ paddingHorizontal: space.lg, paddingTop: space.xl, gap: space.xs }}>
              <View style={[styles.priceRow, { gap: space.sm }]}>
                <Text
                  style={{ fontFamily: fonts.bodyBold, fontSize: 28, lineHeight: 34, fontVariant: ['tabular-nums'] }}
                  accessibilityLabel={`${formatUzs(product.price)} ${t.uiCurrency}`}
                >
                  {formatUzs(product.price)}
                  <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 18 }}>{` ${t.uiCurrency}`}</Text>
                </Text>
                <Text variant="small" tone="muted">{pricingLabel(t, product.pricingType)}</Text>
              </View>
              <Text style={{ fontFamily: fonts.bodySemiBold, fontSize: 20, lineHeight: 26, color: colors.ink }}>
                {product.title}
              </Text>
            </View>

            {/* Trust row: who you are buying from */}
            {seller ? (
              <Pressable
                onPress={() => onOpenSellerProfile?.(product.sellerId)}
                onPressIn={sellerPress.onPressIn}
                onPressOut={sellerPress.onPressOut}
                disabled={!onOpenSellerProfile}
                accessibilityRole="button"
                accessibilityLabel={`${seller.fullName}. ${sellerMeta}`}
                style={{ marginTop: space.xl, marginHorizontal: space.lg }}
              >
                <Animated.View
                  style={[
                    styles.trustRow,
                    {
                      gap: space.md,
                      padding: space.md,
                      borderRadius: radii.lg,
                      backgroundColor: colors.surface,
                      borderColor: colors.line,
                    },
                    sellerPress.animatedStyle,
                  ]}
                >
                  <Avatar name={seller.fullName} uri={seller.avatarUrl} size={44} />
                  <View style={styles.flex}>
                    <View style={[styles.nameRow, { gap: space.xs }]}>
                      <Text variant="bodyStrong" numberOfLines={1} style={styles.shrink}>
                        {seller.fullName || t.cardSellerFallback}
                      </Text>
                      {seller.isPhoneVerified ? (
                        <Icon name="check-circle" size={16} color={colors.success} accessibilityLabel={t.spVerified} />
                      ) : null}
                    </View>
                    <Text variant="small" tone="muted" numberOfLines={1}>{sellerMeta}</Text>
                  </View>
                  <Icon name="chevron-right" size={20} color={colors.muted} />
                </Animated.View>
              </Pressable>
            ) : null}

            {/* Facts */}
            <View style={{ paddingHorizontal: space.lg, marginTop: space.xl, gap: space.md }}>
              {condition ? <FactLine icon={product.productType === 'ONLINE' ? 'globe' : 'tag'} text={condition} /> : null}
              {place ? <FactLine icon="pin" text={place} /> : null}
            </View>

            {/* Description */}
            {product.description ? (
              <View style={{ paddingHorizontal: space.lg, marginTop: space.xxl, gap: space.sm }}>
                <Text variant="label" tone="muted">{t.pdDescription}</Text>
                <Text variant="body">{product.description}</Text>
              </View>
            ) : null}

            {/* Delivery */}
            {scope || methods || payer ? (
              <View style={{ paddingHorizontal: space.lg, marginTop: space.xxl, gap: space.md }}>
                <Text variant="label" tone="muted">{t.pdDelivery}</Text>
                {scope ? <FactLine icon="truck" text={scope} /> : null}
                {methods ? <FactLine icon="package" text={methods} /> : null}
                {payer ? <FactLine icon="banknote" text={payer} /> : null}
              </View>
            ) : null}

            {/* Contact */}
            {!isOwn && (showPhone || showEmail) ? (
              <View style={[styles.contactRow, { paddingHorizontal: space.lg, marginTop: space.xl, gap: space.sm }]}>
                {showPhone ? <Button label={t.pdCall} icon="phone" variant="quiet" size="sm" onPress={handleCall} /> : null}
                {showEmail ? <Button label={t.pdEmail} icon="mail" variant="quiet" size="sm" onPress={handleEmail} /> : null}
              </View>
            ) : null}
          </ScrollView>

          {/* Sticky buy bar */}
          <View
            style={[
              styles.buyBar,
              {
                backgroundColor: colors.surface,
                borderTopColor: colors.line,
                paddingHorizontal: space.lg,
                paddingTop: space.md,
                paddingBottom: Math.max(insets.bottom, space.md),
                gap: space.sm,
              },
            ]}
          >
            <View style={[styles.buyRow, { gap: space.md }]}>
              <Money amount={product.price} size="sm" animate={false} style={styles.shrink} />
              {isOwn ? (
                <Button label={t.pdOwnListing} variant="secondary" disabled onPress={handleBuy} />
              ) : (
                <Button label={t.pdBuySafe} icon="shield" variant="primary" onPress={handleBuy} />
              )}
            </View>
            {!isOwn ? (
              <View style={[styles.holdNote, { gap: space.xs }]}>
                <Icon name="lock" size={14} color={colors.muted} />
                <Text variant="small" tone="muted" style={styles.shrink}>{t.pdHoldNote}</Text>
              </View>
            ) : null}
          </View>
        </View>

        <Sheet visible={priceSheetOpen} onClose={() => setPriceSheetOpen(false)} title={t.pdPriceTitle}>
          <View style={{ gap: space.lg, paddingTop: space.sm }}>
            <Text variant="body" tone="muted">{t.pdPriceDesc}</Text>
            <Input
              label={t.pdPriceLabel}
              value={priceInput}
              onChangeText={setPriceInput}
              keyboardType="numeric"
              trailing={<Text variant="label" tone="muted">{t.uiCurrency}</Text>}
              autoFocus
            />
            <View style={[styles.sheetButtons, { gap: space.sm }]}>
              <Button label={t.pdCancel} variant="secondary" onPress={() => setPriceSheetOpen(false)} style={styles.flex} />
              <Button label={t.pdConfirm} variant="primary" onPress={handleConfirm} style={styles.flex} />
            </View>
          </View>
        </Sheet>
      </WebModalFrame>
    </Modal>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heartHit: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  heartDisc: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  gallery: { width: '100%', aspectRatio: 1, maxHeight: 520 },
  galleryEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  indicator: { position: 'absolute', flexDirection: 'row' },
  indicatorSeg: { flex: 1, height: 2, borderRadius: 1 },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap' },
  trustRow: { flexDirection: 'row', alignItems: 'center', borderWidth: StyleSheet.hairlineWidth },
  nameRow: { flexDirection: 'row', alignItems: 'center' },
  factLine: { flexDirection: 'row', alignItems: 'flex-start' },
  contactRow: { flexDirection: 'row', flexWrap: 'wrap' },
  buyBar: { borderTopWidth: StyleSheet.hairlineWidth },
  buyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  holdNote: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
  sheetButtons: { flexDirection: 'row' },
});
