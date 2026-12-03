import React, { useCallback } from 'react';
import { Text, View, SafeAreaView, ScrollView, TouchableOpacity, Platform, Image, Alert } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { THEME } from '../theme';
import { api } from '../api/client';
import { formatPrice, formatPhoneNumber } from '../utils/formatters';
import { Header } from '../components/Header';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from '../locales/i18n';
import { useShopData } from '../context/ShopDataContext';
import { useAppModals } from '../context/AppModalsContext';
import { styles } from './screenStyles';

export function ProfileScreen() {
  const { currentUser, logout } = useAuth();
  const { lang, setLang, t } = useTranslation();
  const { favoriteProducts, fetchFavorites, userProfileData, fetchUserProfile } = useShopData();
  const { openAuth, openWallet, openAddProduct, openLocationPicker, openAdmin, openNotifications, openEditProfile, openProduct } = useAppModals();
  useFocusEffect(
    useCallback(() => {
      fetchUserProfile();
      fetchFavorites();
    }, [fetchUserProfile, fetchFavorites]),
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />

      <Header
        onOpenLocationPicker={() => openLocationPicker()}
        onOpenWallet={() => openWallet()}
        onOpenAdmin={() => openAdmin()}
        onOpenNotifications={() => openNotifications()}
        onOpenChats={() => router.navigate({ pathname: '/my-trades', params: { view: 'chats' } })}
        onOpenAuth={() => openAuth()}
      />

      <View style={styles.tabViewContainer}>
        {!currentUser ? (
          <View style={styles.guestProfileCard}>
            <Image
              source={require('../../assets/logo-mark.png')}
              style={{ width: 68, height: 82, marginBottom: 16 }}
              resizeMode="contain"
            />
            <View style={{ flexDirection: 'row', alignItems: 'baseline', marginBottom: 6 }}>
              <Text style={{ fontSize: 24, fontWeight: '800', color: '#073B63' }}>Trust</Text>
              <Text style={{ fontSize: 24, fontWeight: '800', color: '#19AB60' }}>tag</Text>
            </View>
            <Text style={styles.guestSubtitle}>
              Online xavfsiz va hamyonbop savdo maydoni. E'lon berish, xarid qilish va xavfsiz hamyondan foydalanish uchun kiring.
            </Text>
            <TouchableOpacity
              style={styles.guestLoginBtn}
              onPress={() => openAuth()}
            >
              <Ionicons name="sparkles" size={18} color="#FFF" />
              <Text style={styles.guestLoginBtnText}>Tizimga Kirish / Ro'yxatdan O'tish</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <ScrollView showsVerticalScrollIndicator={false}>
            <View style={styles.profileCard}>
          <View style={styles.profileHeader}>
            {currentUser?.avatarUrl ? (
              <Image source={{ uri: currentUser.avatarUrl }} style={styles.profileAvatarPlaceholder} />
            ) : (
              <View style={styles.profileAvatarPlaceholder}>
                <Text style={styles.profileAvatarText}>
                  {currentUser?.fullName?.charAt(0) || 'U'}
                </Text>
              </View>
            )}
            <View style={{ flex: 1, marginLeft: 14 }}>
              <Text style={styles.profileName}>{currentUser?.fullName}</Text>
              <Text style={styles.profilePhone}>{formatPhoneNumber(currentUser?.phoneNumber)}</Text>
              <View style={styles.phoneVerifiedRow}>
                <Ionicons name="checkmark-circle" size={14} color={THEME.colors.safeGreen} />
                <Text style={styles.phoneVerifiedText}>Phone Verified Safe-Trader (SMS)</Text>
              </View>
            </View>
          </View>

          {/* Trust Counters */}
          <View style={styles.trustCounterRow}>
            <View style={styles.trustCounterBox}>
              <Text style={styles.trustCounterVal}>{currentUser?.successfulSalesCount}</Text>
              <Text style={styles.trustCounterLabel}>Sales Completed</Text>
            </View>
            <View style={styles.trustCounterBox}>
              <Text style={styles.trustCounterVal}>{currentUser?.successfulBuysCount}</Text>
              <Text style={styles.trustCounterLabel}>Purchases via Safe-Hold</Text>
            </View>
            <View style={styles.trustCounterBox}>
              <Text style={[styles.trustCounterVal, { color: THEME.colors.alertRed }]}>
                {currentUser?.unresolvedReportsCount}
              </Text>
              <Text style={styles.trustCounterLabel}>Open Reports</Text>
            </View>
          </View>

          <TouchableOpacity style={styles.editProfileBtn} onPress={() => openEditProfile()}>
            <Ionicons name="create-outline" size={16} color={THEME.colors.primary} />
            <Text style={styles.editProfileBtnText}>{t.editProfile}</Text>
          </TouchableOpacity>
        </View>

        {/* Saved Watchlist Section */}
        <View style={styles.profileSection}>
          <View style={styles.sectionTitleRow}>
            <Ionicons name="heart" size={16} color={THEME.colors.alertRed} />
            <Text style={styles.profileSectionTitle}>My Saved Watchlist ({favoriteProducts.length})</Text>
          </View>
          {favoriteProducts.length === 0 ? (
            <Text style={styles.emptyWatchlistText}>
              No saved items yet. Tap the heart icon on any listing to save it to your Watchlist.
            </Text>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
              {favoriteProducts.map((fav) => (
                <TouchableOpacity
                  key={fav.id}
                  style={styles.watchlistThumbCard}
                  onPress={() => openProduct(fav)}
                >
                  <Image source={{ uri: fav.images?.[0] }} style={styles.watchlistThumbImg} />
                  <Text style={styles.watchlistThumbTitle} numberOfLines={1}>{fav.title}</Text>
                  <Text style={styles.watchlistThumbPrice}>{formatPrice(fav.price)}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}
        </View>

        {/* Verified Trade Reviews Section */}
        <View style={styles.profileSection}>
          <View style={styles.sectionTitleRow}>
            <Ionicons name="star" size={16} color={THEME.colors.vipGold} />
            <Text style={styles.profileSectionTitle}>
              Verified Trade Reviews ({userProfileData?.reviewsReceived?.length || 0})
            </Text>
          </View>
          {(!userProfileData?.reviewsReceived || userProfileData.reviewsReceived.length === 0) ? (
            <Text style={styles.emptyWatchlistText}>
              No reviews yet. Authentic reviews can only be left by real trading partners after a Safe Trade is completed.
            </Text>
          ) : (
            userProfileData.reviewsReceived.map((rev: any) => (
              <View key={rev.id} style={styles.reviewItemBox}>
                <View style={styles.reviewItemHeader}>
                  <Text style={styles.reviewAuthor}>{rev.author?.fullName}</Text>
                  <Text style={styles.reviewStars}>{'⭐'.repeat(rev.rating)}</Text>
                </View>
                {rev.comment ? (
                  <Text style={styles.reviewCommentText}>"{rev.comment}"</Text>
                ) : null}
                <Text style={styles.reviewDateText}>{new Date(rev.createdAt).toLocaleDateString()}</Text>
              </View>
            ))
          )}
        </View>

        {/* Language Switcher */}
        <View style={styles.profileSection}>
          <View style={styles.sectionTitleRow}>
            <Ionicons name="globe-outline" size={16} color={THEME.colors.primary} />
            <Text style={styles.profileSectionTitle}>{t.chooseLanguage}</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            {[
              { code: 'uz', label: "O'zbekcha 🇺🇿" },
              { code: 'ru', label: "Русский 🇷🇺" },
              { code: 'en', label: "English 🇬🇧" },
            ].map((item) => (
              <TouchableOpacity
                key={item.code}
                style={[
                  styles.langChip,
                  lang === item.code && styles.langChipActive,
                ]}
                onPress={() => setLang(item.code as any)}
              >
                <Text
                  style={[
                    styles.langChipText,
                    lang === item.code && styles.langChipTextActive,
                  ]}
                >
                  {item.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <TouchableOpacity
          style={styles.profileActionBtn}
          onPress={() => openAuth()}
        >
          <Ionicons name="sparkles-outline" size={20} color={THEME.colors.primary} />
          <Text style={styles.profileActionText}>Yangi Akkaunt Ochish / Kirish (Google, TG, Email, Tel)</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.profileActionBtn}
          onPress={logout}
        >
          <Ionicons name="log-out-outline" size={20} color={THEME.colors.alertRed} />
          <Text style={[styles.profileActionText, { color: THEME.colors.alertRed }]}>{t.logout || 'Chiqish'}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.profileActionBtn}
          onPress={() => openAddProduct()}
        >
          <Ionicons name="add-circle-outline" size={20} color={THEME.colors.primary} />
          <Text style={styles.profileActionText}>{t.addProduct}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.profileActionBtn}
          onPress={() => {
            router.navigate({ pathname: '/my-trades', params: { view: 'chats' } });
          }}
        >
          <Ionicons name="chatbubbles-outline" size={20} color={THEME.colors.primary} />
          <Text style={styles.profileActionText}>{t.allChats || 'Barcha Chatlar va Xabarlar'}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.profileActionBtn}
          onPress={() => {
            router.navigate({ pathname: '/my-trades', params: { view: 'products' } });
          }}
        >
          <Ionicons name="cube-outline" size={20} color={THEME.colors.primary} />
          <Text style={styles.profileActionText}>{t.myProductsAndChats || 'Mening E\'lonlarim & Xabarlar'}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.profileActionBtn}
          onPress={() => openWallet()}
        >
          <Ionicons name="card-outline" size={20} color={THEME.colors.primary} />
          <Text style={styles.profileActionText}>{t.wallet}</Text>
        </TouchableOpacity>

        {/* Account Deletion (Google Play / App Store Compliance) */}
        <TouchableOpacity
          style={[styles.profileActionBtn, { borderColor: '#FEE2E2', backgroundColor: '#FEF2F2' }]}
          onPress={() => {
            const executeDelete = () => {
              api.deleteAccount()
                .then(() => {
                  Alert.alert('Muvaffaqiyatli', 'Hisob muvaffaqiyatli o\'chirildi.');
                  logout();
                })
                .catch((err) => Alert.alert('Xatolik', err.message));
            };

            if (Platform.OS === 'web' && typeof window !== 'undefined' && window.confirm) {
              if (window.confirm('Haqiqatan ham hisobingizni o\'chirmoqchimisiz? Bu amalni ortga qaytarib bo\'lmaydi.')) {
                executeDelete();
              }
            } else {
              Alert.alert(
                'Hisobni o\'chirish',
                'Haqiqatan ham hisobingizni o\'chirmoqchimisiz? Bu amalni ortga qaytarib bo\'lmaydi.',
                [
                  { text: 'Bekor qilish', style: 'cancel' },
                  { text: 'O\'chirish', style: 'destructive', onPress: executeDelete },
                ]
              );
            }
          }}
        >
          <Ionicons name="trash-outline" size={20} color={THEME.colors.alertRed} />
          <Text style={[styles.profileActionText, { color: THEME.colors.alertRed }]}>{t.deleteAccount}</Text>
        </TouchableOpacity>

        {/* Trusttag Brand Footer */}
        <View style={styles.brandFooter}>
          <Image
            source={require('../../assets/logo-mark.png')}
            style={{ width: 28, height: 34, opacity: 0.85, marginBottom: 4 }}
            resizeMode="contain"
          />
          <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
            <Text style={{ fontSize: 15, fontWeight: '800', color: '#073B63' }}>Trust</Text>
            <Text style={{ fontSize: 15, fontWeight: '800', color: '#19AB60' }}>tag</Text>
          </View>
          <Text style={styles.brandFooterSlogan}>ONLINE XAVFSIZ VA HAMYONBOP SAVDO</Text>
          <Text style={styles.brandFooterVersion}>Versiya 1.0.0 • Central Safe-Hold</Text>
        </View>

        <View style={{ height: 90 }} />
      </ScrollView>
        )}
      </View>
    </SafeAreaView>
  );
}
