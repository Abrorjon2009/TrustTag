import React, { useState, useEffect } from 'react';
import { View, Text, Modal, TouchableOpacity, ScrollView, Image, StyleSheet, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { THEME } from '../theme';
import { Product } from '../types';
import { api } from '../api/client';
import { formatPrice } from '../utils/formatters';
import { WebModalFrame } from './WebModalFrame';
import { useTranslation } from '../locales/i18n';

interface SellerProfileModalProps {
  sellerId: string | null;
  visible: boolean;
  onClose: () => void;
  onSelectProduct: (product: Product) => void;
}

export const SellerProfileModal: React.FC<SellerProfileModalProps> = ({
  sellerId,
  visible,
  onClose,
  onSelectProduct,
}) => {
  const { t } = useTranslation();
  const [profile, setProfile] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (visible && sellerId) {
      setIsLoading(true);
      setProfile(null);
      api
        .getUserProfile(sellerId)
        .then((data) => setProfile(data))
        .catch((err) => console.error('Failed to load seller profile:', err))
        .finally(() => setIsLoading(false));
    }
  }, [visible, sellerId]);

  if (!visible || !sellerId) return null;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <WebModalFrame>
        <View style={styles.container}>
          <View style={styles.header}>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="arrow-back" size={24} color={THEME.colors.textPrimary} />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>{t.sellerProfile}</Text>
            <View style={{ width: 32 }} />
          </View>

          {isLoading ? (
            <View style={styles.loaderCenter}>
              <ActivityIndicator size="large" color={THEME.colors.primary} />
            </View>
          ) : !profile ? (
            <View style={styles.loaderCenter}>
              <Text style={styles.emptyText}>{t.spNotFound}</Text>
            </View>
          ) : (
            <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
              {/* Seller Card */}
              <View style={styles.profileCard}>
                <View style={styles.profileRow}>
                  {profile.avatarUrl ? (
                    <Image source={{ uri: profile.avatarUrl }} style={styles.avatar} />
                  ) : (
                    <View style={[styles.avatar, styles.avatarPlaceholder]}>
                      <Text style={styles.avatarInitial}>{profile.fullName?.charAt(0) || 'S'}</Text>
                    </View>
                  )}
                  <View style={{ flex: 1, marginLeft: 14 }}>
                    <Text style={styles.name}>{profile.fullName}</Text>
                    <View style={styles.badgeRow}>
                      {profile.isPhoneVerified && (
                        <View style={styles.verifiedBadge}>
                          <Ionicons name="checkmark-circle" size={13} color={THEME.colors.safeGreen} />
                          <Text style={styles.verifiedText}>{t.spVerified}</Text>
                        </View>
                      )}
                      <View style={styles.ratingBadge}>
                        <Ionicons name="star" size={13} color={THEME.colors.vipGold} />
                        <Text style={styles.ratingText}>{profile.averageRating ?? 5.0}</Text>
                      </View>
                    </View>
                  </View>
                </View>

                <View style={styles.statsRow}>
                  <View style={styles.statBox}>
                    <Text style={styles.statVal}>{profile.successfulSalesCount ?? 0}</Text>
                    <Text style={styles.statLabel}>{t.spSales}</Text>
                  </View>
                  <View style={styles.statBox}>
                    <Text style={styles.statVal}>{profile.successfulBuysCount ?? 0}</Text>
                    <Text style={styles.statLabel}>{t.spBuys}</Text>
                  </View>
                  <View style={styles.statBox}>
                    <Text style={[styles.statVal, { color: THEME.colors.alertRed }]}>
                      {profile.unresolvedReportsCount ?? 0}
                    </Text>
                    <Text style={styles.statLabel}>{t.spReports}</Text>
                  </View>
                </View>
              </View>

              {/* Active Listings */}
              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>
                  {t.spActiveListings.replace('{n}', String(profile.productsListed?.length || 0))}
                </Text>
                {!profile.productsListed || profile.productsListed.length === 0 ? (
                  <Text style={styles.emptyText}>{t.spNoListings}</Text>
                ) : (
                  profile.productsListed.map((prod: Product) => (
                    <TouchableOpacity
                      key={prod.id}
                      style={styles.listingRow}
                      onPress={() => {
                        onClose();
                        onSelectProduct(prod);
                      }}
                    >
                      <Image
                        source={{ uri: prod.images?.[0] || 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=200' }}
                        style={styles.listingThumb}
                      />
                      <View style={{ flex: 1, marginLeft: 10 }}>
                        <Text style={styles.listingTitle} numberOfLines={1}>{prod.title}</Text>
                        <Text style={styles.listingPrice}>{formatPrice(prod.price)}</Text>
                      </View>
                      <Ionicons name="chevron-forward" size={18} color={THEME.colors.textMuted} />
                    </TouchableOpacity>
                  ))
                )}
              </View>

              {/* Reviews */}
              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>
                  {t.spReviews.replace('{n}', String(profile.reviewsReceived?.length || 0))}
                </Text>
                {!profile.reviewsReceived || profile.reviewsReceived.length === 0 ? (
                  <Text style={styles.emptyText}>{t.spNoReviews}</Text>
                ) : (
                  profile.reviewsReceived.map((rev: any) => (
                    <View key={rev.id} style={styles.reviewBox}>
                      <View style={styles.reviewHeader}>
                        <Text style={styles.reviewAuthor}>{rev.author?.fullName || t.spAnonymous}</Text>
                        <Text style={styles.reviewStars}>{'⭐'.repeat(rev.rating)}</Text>
                      </View>
                      {rev.comment ? <Text style={styles.reviewComment}>"{rev.comment}"</Text> : null}
                      <Text style={styles.reviewDate}>{new Date(rev.createdAt).toLocaleDateString()}</Text>
                    </View>
                  ))
                )}
              </View>
              <View style={{ height: 40 }} />
            </ScrollView>
          )}
        </View>
      </WebModalFrame>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: THEME.colors.canvasBg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: THEME.colors.borderSubtle,
  },
  closeBtn: { padding: 6 },
  headerTitle: { fontSize: 17, fontWeight: '800', color: THEME.colors.textPrimary },
  loaderCenter: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  body: { flex: 1, padding: 14 },
  profileCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: THEME.borderRadius.lg,
    padding: 16,
    marginBottom: 12,
    ...THEME.shadows.card,
  },
  profileRow: { flexDirection: 'row', alignItems: 'center' },
  avatar: { width: 58, height: 58, borderRadius: 29 },
  avatarPlaceholder: { backgroundColor: THEME.colors.primary, justifyContent: 'center', alignItems: 'center' },
  avatarInitial: { color: '#FFF', fontSize: 22, fontWeight: '800' },
  name: { fontSize: 18, fontWeight: '800', color: THEME.colors.textPrimary },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: THEME.colors.safeGreenLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    gap: 4,
  },
  verifiedText: { fontSize: 11, fontWeight: '700', color: THEME.colors.safeGreen },
  ratingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: THEME.colors.vipGoldLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    gap: 4,
  },
  ratingText: { fontSize: 11, fontWeight: '800', color: '#B45309' },
  statsRow: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: THEME.colors.borderSubtle,
    marginTop: 14,
    paddingTop: 12,
  },
  statBox: { flex: 1, alignItems: 'center' },
  statVal: { fontSize: 17, fontWeight: '900', color: THEME.colors.textPrimary },
  statLabel: { fontSize: 11, color: THEME.colors.textSecondary, marginTop: 2 },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: THEME.borderRadius.lg,
    padding: 16,
    marginBottom: 12,
    ...THEME.shadows.card,
  },
  sectionTitle: { fontSize: 14, fontWeight: '800', color: THEME.colors.textPrimary, marginBottom: 10 },
  emptyText: { fontSize: 12, color: THEME.colors.textMuted },
  listingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderTopWidth: 0.5,
    borderTopColor: THEME.colors.borderSubtle,
  },
  listingThumb: { width: 48, height: 48, borderRadius: 8, backgroundColor: '#F1F5F9' },
  listingTitle: { fontSize: 13, fontWeight: '700', color: THEME.colors.textPrimary },
  listingPrice: { fontSize: 13, fontWeight: '800', color: THEME.colors.primary, marginTop: 2 },
  reviewBox: {
    paddingVertical: 10,
    borderTopWidth: 0.5,
    borderTopColor: THEME.colors.borderSubtle,
  },
  reviewHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  reviewAuthor: { fontSize: 12, fontWeight: '700', color: THEME.colors.textPrimary },
  reviewStars: { fontSize: 11 },
  reviewComment: { fontSize: 12, color: THEME.colors.textSecondary, fontStyle: 'italic', marginTop: 4 },
  reviewDate: { fontSize: 10, color: THEME.colors.textMuted, marginTop: 4 },
});
