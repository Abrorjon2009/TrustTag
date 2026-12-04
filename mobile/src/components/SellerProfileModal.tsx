import React, { useEffect, useState } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useShopData } from '../context/ShopDataContext';
import { useTranslation } from '../locales/i18n';
import { Icon, useTheme } from '../design';
import { Product } from '../types';
import { Avatar, Divider, EmptyState, IconButton, Skeleton, Text } from './ui';
import { ProductCard } from './ProductCard';
import { WebModalFrame } from './WebModalFrame';

interface SellerProfileModalProps {
  sellerId: string | null;
  visible: boolean;
  onClose: () => void;
  onSelectProduct: (product: Product) => void;
}

interface SellerReview {
  id: string;
  rating: number;
  comment?: string | null;
  createdAt: string;
  author?: { fullName?: string | null } | null;
}

interface SellerProfile {
  fullName: string;
  avatarUrl?: string | null;
  isPhoneVerified?: boolean;
  createdAt?: string;
  successfulSalesCount?: number;
  successfulBuysCount?: number;
  unresolvedReportsCount?: number;
  productsListed?: Product[];
  reviewsReceived?: SellerReview[];
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}.${mm}.${d.getFullYear()}`;
}

export const SellerProfileModal: React.FC<SellerProfileModalProps> = ({
  sellerId,
  visible,
  onClose,
  onSelectProduct,
}) => {
  const { currentUser } = useAuth();
  const { favoriteProductIds, toggleFavorite } = useShopData();
  const { t } = useTranslation();
  const { colors, space } = useTheme();
  const insets = useSafeAreaInsets();
  const [profile, setProfile] = useState<SellerProfile | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (visible && sellerId) {
      setIsLoading(true);
      setProfile(null);
      api
        .getUserProfile(sellerId)
        .then(setProfile)
        .catch(console.error)
        .finally(() => setIsLoading(false));
    }
  }, [visible, sellerId]);

  if (!visible || !sellerId) return null;

  const listings = profile?.productsListed ?? [];
  const reviews = profile?.reviewsReceived ?? [];
  const sinceYear = profile?.createdAt ? new Date(profile.createdAt).getFullYear() : null;
  const stats = profile
    ? [
        `${t.spSales}: ${profile.successfulSalesCount ?? 0}`,
        `${t.spBuys}: ${profile.successfulBuysCount ?? 0}`,
        sinceYear ? t.pdMemberSince.replace('{y}', String(sinceYear)) : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : '';
  const reports = profile?.unresolvedReportsCount ?? 0;

  const openListing = (product: Product) => {
    onClose();
    onSelectProduct(product);
  };

  const renderGrid = () => (
    <View style={[styles.gridRow, { paddingHorizontal: space.lg, gap: space.md }]}>
      {[0, 1].map((col) => (
        <View key={col} style={[styles.flex, { gap: space.xl }]}>
          {listings.map((item, idx) =>
            idx % 2 === col ? (
              <ProductCard
                key={item.id}
                product={item}
                onPress={() => openListing(item)}
                isFavorite={favoriteProductIds.includes(item.id)}
                onToggleFavorite={currentUser ? () => toggleFavorite(item.id) : undefined}
              />
            ) : null,
          )}
        </View>
      ))}
    </View>
  );

  const renderSkeleton = () => (
    <View style={{ paddingHorizontal: space.lg, gap: space.xxl, paddingTop: space.lg }}>
      <View style={[styles.identity, { gap: space.lg }]}>
        <Skeleton width={64} height={64} radius={32} />
        <View style={[styles.flex, { gap: space.sm }]}>
          <Skeleton width="60%" height={22} />
          <Skeleton width="85%" height={14} />
        </View>
      </View>
      <View style={[styles.gridRow, { gap: space.md }]}>
        {[0, 1].map((col) => (
          <View key={col} style={[styles.flex, { gap: space.sm }]}>
            <View style={styles.square}>
              <Skeleton height="100%" radius={12} />
            </View>
            <Skeleton width="45%" height={16} />
            <Skeleton width="80%" height={12} />
          </View>
        ))}
      </View>
    </View>
  );

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <WebModalFrame>
        <View style={[styles.flex, { backgroundColor: colors.paper }]}>
          <View
            style={[
              styles.topBar,
              { paddingTop: insets.top + space.xs, paddingHorizontal: space.sm, gap: space.xs },
            ]}
          >
            <IconButton icon="arrow-left" accessibilityLabel={t.uiClose} onPress={onClose} />
            <Text variant="heading" numberOfLines={1} style={styles.flex}>
              {t.sellerProfile}
            </Text>
          </View>

          {isLoading ? (
            renderSkeleton()
          ) : !profile ? (
            <EmptyState icon="user" title={t.spNotFound} actionLabel={t.uiClose} onAction={onClose} />
          ) : (
            <ScrollView
              style={styles.flex}
              contentContainerStyle={{ paddingBottom: insets.bottom + space.xxxl }}
              showsVerticalScrollIndicator={false}
            >
              {/* Identity */}
              <View style={[styles.identity, { paddingHorizontal: space.lg, paddingTop: space.lg, gap: space.lg }]}>
                <Avatar name={profile.fullName} uri={profile.avatarUrl ?? undefined} size={64} />
                <View style={[styles.flex, { gap: space.xs }]}>
                  <Text variant="title" numberOfLines={2}>
                    {profile.fullName || t.cardSellerFallback}
                  </Text>
                  {profile.isPhoneVerified ? (
                    <View style={[styles.inline, { gap: space.xs }]}>
                      <Icon name="check-circle" size={16} color={colors.success} />
                      <Text variant="small" style={{ color: colors.success }}>{t.spVerified}</Text>
                    </View>
                  ) : null}
                </View>
              </View>
              <View style={{ paddingHorizontal: space.lg, marginTop: space.md, gap: space.xs }}>
                <Text variant="label" tone="muted">{stats}</Text>
                {reports > 0 ? (
                  <View style={[styles.inline, { gap: space.xs }]}>
                    <Icon name="flag" size={14} color={colors.muted} />
                    <Text variant="small" tone="muted">{t.pdReports.replace('{n}', String(reports))}</Text>
                  </View>
                ) : null}
              </View>

              {/* Listings */}
              <View style={{ marginTop: space.xxl, gap: space.md }}>
                <Text variant="heading" style={{ paddingHorizontal: space.lg }}>
                  {t.spActiveListings.replace('{n}', String(listings.length))}
                </Text>
                {listings.length ? (
                  renderGrid()
                ) : (
                  <Text variant="body" tone="muted" style={{ paddingHorizontal: space.lg }}>
                    {t.spNoListings}
                  </Text>
                )}
              </View>

              {/* Reviews */}
              <View style={{ marginTop: space.xxl, paddingHorizontal: space.lg, gap: space.md }}>
                <Text variant="heading">{t.spReviews.replace('{n}', String(reviews.length))}</Text>
                {reviews.length ? (
                  reviews.map((review, i) => (
                    <View key={review.id} style={{ gap: space.md }}>
                      {i > 0 ? <Divider /> : null}
                      <View style={{ gap: space.xs }}>
                        <View style={[styles.inline, { gap: space.sm }]}>
                          <Text variant="bodyStrong" numberOfLines={1} style={styles.shrink}>
                            {review.author?.fullName || t.spAnonymous}
                          </Text>
                          <View style={[styles.inline, { gap: 2 }]}>
                            <Icon name="star" size={14} color={colors.ink} />
                            <Text variant="small">{t.pdRating.replace('{n}', String(review.rating))}</Text>
                          </View>
                        </View>
                        {review.comment ? <Text variant="body">{review.comment}</Text> : null}
                        <Text variant="small" tone="muted">{formatDate(review.createdAt)}</Text>
                      </View>
                    </View>
                  ))
                ) : (
                  <Text variant="body" tone="muted">{t.spNoReviews}</Text>
                )}
              </View>
            </ScrollView>
          )}
        </View>
      </WebModalFrame>
    </Modal>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center' },
  identity: { flexDirection: 'row', alignItems: 'center' },
  inline: { flexDirection: 'row', alignItems: 'center' },
  gridRow: { flexDirection: 'row', alignItems: 'flex-start' },
  square: { width: '100%', aspectRatio: 1 },
});
