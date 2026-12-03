import React, { useState, useCallback } from 'react';
import { Text, View, SafeAreaView, RefreshControl, TouchableOpacity, ActivityIndicator, FlatList, Image } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { THEME } from '../theme';
import { formatPrice } from '../utils/formatters';
import { Header } from '../components/Header';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from '../locales/i18n';
import { useShopData } from '../context/ShopDataContext';
import { useAppModals } from '../context/AppModalsContext';
import { styles } from './screenStyles';

export function TradesScreen() {
  const { currentUser } = useAuth();
  const { t } = useTranslation();
  const { userTrades, isLoadingTrades, fetchUserTrades, myProducts, isLoadingMyProducts, fetchMyProducts } = useShopData();
  const { openAuth, openWallet, openAddProduct, openLocationPicker, openAdmin, openNotifications, openProduct, openTrade } = useAppModals();
  const { view } = useLocalSearchParams<{ view?: string }>();
  const chatsSubTab: 'ALL_CHATS' | 'MY_PRODUCTS' = view === 'products' ? 'MY_PRODUCTS' : 'ALL_CHATS';
  const [chatFilter, setChatFilter] = useState<'ALL' | 'BUYING' | 'SELLING'>('ALL');

  // Refetch whenever the tab gains focus (replaces the old activeTab effect).
  useFocusEffect(
    useCallback(() => {
      fetchUserTrades();
      fetchMyProducts();
    }, [fetchUserTrades, fetchMyProducts]),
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
        {/* Top Title & Quick Post Button */}
        <View style={styles.chatsHeaderRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.screenTitle}>
              {chatsSubTab === 'ALL_CHATS' ? (t.allChats || 'All Chats') : (t.myProductsAndChats || 'My Products & Chats')}
            </Text>
            <Text style={styles.screenSubtitle}>
              {chatsSubTab === 'ALL_CHATS'
                ? 'Barcha xaridor va sotuvchilar bilan savdo suhbatlari'
                : 'Siz joylashtirgan e\'lonlar va ularga kelgan xaridor xabarlari'}
            </Text>
          </View>
          {chatsSubTab === 'MY_PRODUCTS' && (
            <TouchableOpacity
              style={styles.addNewProductBtn}
              onPress={() => openAddProduct()}
              activeOpacity={0.85}
            >
              <Ionicons name="add" size={18} color="#FFFFFF" />
              <Text style={styles.addNewProductBtnText}>Yangi E'lon</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Segmented Top Switcher: All Chats vs My Products & Chats */}
        <View style={styles.segmentContainer}>
          <TouchableOpacity
            style={[styles.segmentBtn, chatsSubTab === 'ALL_CHATS' && styles.segmentBtnActive]}
            onPress={() => router.setParams({ view: 'chats' })}
            activeOpacity={0.8}
          >
            <Ionicons
              name="chatbubbles"
              size={16}
              color={chatsSubTab === 'ALL_CHATS' ? '#FFFFFF' : THEME.colors.textSecondary}
            />
            <Text style={[styles.segmentBtnText, chatsSubTab === 'ALL_CHATS' && styles.segmentBtnTextActive]}>
              {t.allChats || 'All Chats'} ({userTrades.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.segmentBtn, chatsSubTab === 'MY_PRODUCTS' && styles.segmentBtnActive]}
            onPress={() => {
              router.setParams({ view: 'products' });
              fetchMyProducts();
            }}
            activeOpacity={0.8}
          >
            <Ionicons
              name="cube"
              size={16}
              color={chatsSubTab === 'MY_PRODUCTS' ? '#FFFFFF' : THEME.colors.textSecondary}
            />
            <Text style={[styles.segmentBtnText, chatsSubTab === 'MY_PRODUCTS' && styles.segmentBtnTextActive]}>
              {t.myProductsAndChats || 'My Products'} ({myProducts.length})
            </Text>
          </TouchableOpacity>
        </View>

        {/* SUB-TAB 1: ALL CHATS */}
        {chatsSubTab === 'ALL_CHATS' && (
          <View style={{ flex: 1 }}>
            {/* Filter Chips: All / Buying / Selling */}
            <View style={styles.chatFilterRow}>
              {(['ALL', 'BUYING', 'SELLING'] as const).map((filter) => {
                const count =
                  filter === 'ALL'
                    ? userTrades.length
                    : filter === 'BUYING'
                    ? userTrades.filter((t) => t.buyerId === currentUser?.id).length
                    : userTrades.filter((t) => t.sellerId === currentUser?.id).length;
                const label =
                  filter === 'ALL'
                    ? `${t.all || 'Barchasi'} (${count})`
                    : filter === 'BUYING'
                    ? `🛒 ${t.buying || 'Xaridlarim'} (${count})`
                    : `📦 ${t.selling || 'Sotuvlarim'} (${count})`;
                return (
                  <TouchableOpacity
                    key={filter}
                    style={[styles.chatFilterChip, chatFilter === filter && styles.chatFilterChipActive]}
                    onPress={() => setChatFilter(filter)}
                  >
                    <Text
                      style={[
                        styles.chatFilterChipText,
                        chatFilter === filter && styles.chatFilterChipTextActive,
                      ]}
                    >
                      {label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {isLoadingTrades ? (
              <View style={styles.centerLoader}>
                <ActivityIndicator size="large" color={THEME.colors.primary} />
              </View>
            ) : (
              (() => {
                const filteredTrades = userTrades.filter((t) => {
                  if (chatFilter === 'BUYING') return t.buyerId === currentUser?.id;
                  if (chatFilter === 'SELLING') return t.sellerId === currentUser?.id;
                  return true;
                });

                if (filteredTrades.length === 0) {
                  return (
                    <View style={styles.emptyContainer}>
                      <Ionicons name="chatbubbles-outline" size={54} color={THEME.colors.textMuted} />
                      <Text style={styles.emptyTitle}>{t.noChatsYet || 'Hozircha chatlar mavjud emas'}</Text>
                      <Text style={styles.emptySubtitle}>
                        Bozordagi mahsulotlarni ko'rib, sotuvchi bilan suhbat boshlang yoki o'z e'loningizni joylashtiring!
                      </Text>
                      <TouchableOpacity
                        style={styles.emptyActionBtn}
                        onPress={() => router.navigate('/')}
                      >
                        <Ionicons name="storefront-outline" size={18} color="#FFF" />
                        <Text style={styles.emptyActionBtnText}>Bozorga O'tish</Text>
                      </TouchableOpacity>
                    </View>
                  );
                }

                return (
                  <FlatList
                    data={filteredTrades}
                    keyExtractor={(item) => item.id}
                    contentContainerStyle={{ paddingBottom: 90 }}
                    refreshControl={
                      <RefreshControl
                        refreshing={isLoadingTrades}
                        onRefresh={() => {
                          fetchUserTrades();
                          fetchMyProducts();
                        }}
                        colors={[THEME.colors.primary]}
                      />
                    }
                    renderItem={({ item }) => {
                      const isBuyer = item.buyerId === currentUser?.id;
                      const partner = isBuyer ? item.seller : item.buyer;
                      const lastMsg = item.chatMessages?.[0]?.messageText;
                      const lastTime = item.chatMessages?.[0]?.createdAt || item.updatedAt;

                      return (
                        <TouchableOpacity
                          style={styles.chatListItem}
                          onPress={() => openTrade(item.id)}
                          activeOpacity={0.85}
                        >
                          {/* Partner Avatar */}
                          <View style={styles.chatAvatarContainer}>
                            {partner?.avatarUrl ? (
                              <Image source={{ uri: partner.avatarUrl }} style={styles.chatPartnerAvatar} />
                            ) : (
                              <View style={[styles.chatPartnerAvatar, styles.chatAvatarPlaceholder]}>
                                <Text style={styles.chatAvatarInitial}>
                                  {partner?.fullName?.charAt(0) || 'U'}
                                </Text>
                              </View>
                            )}
                            <View style={[styles.roleBadgeDot, { backgroundColor: isBuyer ? '#3B82F6' : '#10B981' }]} />
                          </View>

                          {/* Chat Details */}
                          <View style={styles.chatContentCol}>
                            <View style={styles.chatTitleRow}>
                              <Text style={styles.chatPartnerName} numberOfLines={1}>
                                {partner?.fullName || 'Foydalanuvchi'}
                              </Text>
                              <Text style={styles.chatTimeText}>
                                {lastTime ? new Date(lastTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                              </Text>
                            </View>

                            {/* Product & Price Snippet */}
                            <View style={styles.chatProductSnippet}>
                              <Ionicons name="cube-outline" size={13} color={THEME.colors.textSecondary} />
                              <Text style={styles.chatProductTitle} numberOfLines={1}>
                                {item.product?.title}
                              </Text>
                              <Text style={styles.chatProductPrice}>
                                {formatPrice(item.agreedPrice)}
                              </Text>
                            </View>

                            {/* Last Message Preview */}
                            <Text style={styles.chatLastMessage} numberOfLines={1}>
                              {lastMsg ? `💬 ${lastMsg}` : `ℹ️ ${item.banner?.title || 'Kelishuv boshlandi'}`}
                            </Text>

                            {/* Escrow Status Pill */}
                            <View style={styles.chatStatusRow}>
                              <View style={[styles.chatStatusPill, { backgroundColor: item.banner?.badgeBg || '#F1F5F9' }]}>
                                <Ionicons
                                  name={
                                    item.banner?.color === 'green'
                                      ? 'shield-checkmark'
                                      : item.banner?.color === 'yellow'
                                      ? 'warning'
                                      : item.banner?.color === 'blue'
                                      ? 'checkmark-circle'
                                      : item.banner?.color === 'red'
                                      ? 'alert-circle'
                                      : 'time'
                                  }
                                  size={12}
                                  color={item.banner?.badgeText || '#475569'}
                                />
                                <Text style={[styles.chatStatusPillText, { color: item.banner?.badgeText || '#475569' }]}>
                                  {item.banner?.title || item.status}
                                </Text>
                              </View>
                              <Text style={styles.chatRoleTag}>
                                {isBuyer ? '🛒 Siz Xaridorsiz' : '📦 Siz Sotuvchisiz'}
                              </Text>
                            </View>
                          </View>

                          <Ionicons name="chevron-forward" size={18} color={THEME.colors.textMuted} />
                        </TouchableOpacity>
                      );
                    }}
                  />
                );
              })()
            )}
          </View>
        )}

        {/* SUB-TAB 2: MY PRODUCTS & THEIR CHATS */}
        {chatsSubTab === 'MY_PRODUCTS' && (
          <View style={{ flex: 1 }}>
            {isLoadingMyProducts ? (
              <View style={styles.centerLoader}>
                <ActivityIndicator size="large" color={THEME.colors.primary} />
              </View>
            ) : myProducts.length === 0 ? (
              <View style={styles.emptyContainer}>
                <Ionicons name="cube-outline" size={54} color={THEME.colors.textMuted} />
                <Text style={styles.emptyTitle}>{t.noProductsListed || 'Siz hali e\'lon joylashtirmagansiz'}</Text>
                <Text style={styles.emptySubtitle}>
                  Mahsulotingizni joylashtiring, xaridorlardan kelgan barcha savdo xabarlari va takliflar shu yerda aks etadi!
                </Text>
                <TouchableOpacity
                  style={styles.emptyActionBtn}
                  onPress={() => openAddProduct()}
                >
                  <Ionicons name="add-circle" size={18} color="#FFF" />
                  <Text style={styles.emptyActionBtnText}>{t.addProduct || 'E\'lon Berish'}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <FlatList
                data={myProducts}
                keyExtractor={(p) => p.id}
                contentContainerStyle={{ paddingBottom: 90 }}
                refreshControl={
                  <RefreshControl
                    refreshing={isLoadingMyProducts}
                    onRefresh={() => {
                      fetchMyProducts();
                      fetchUserTrades();
                    }}
                    colors={[THEME.colors.primary]}
                  />
                }
                renderItem={({ item: prod }) => {
                  const prodChats = userTrades.filter((t) => t.productId === prod.id);
                  const prodImg = prod.images?.[0];

                  return (
                    <View style={styles.productChatGroupCard}>
                      {/* Product Header Row */}
                      <TouchableOpacity
                        style={styles.prodGroupHeader}
                        onPress={() => openProduct(prod)}
                        activeOpacity={0.88}
                      >
                        {prodImg ? (
                          <Image source={{ uri: prodImg }} style={styles.prodGroupThumb} />
                        ) : (
                          <View style={[styles.prodGroupThumb, styles.chatAvatarPlaceholder]}>
                            <Ionicons name="image-outline" size={20} color={THEME.colors.textMuted} />
                          </View>
                        )}
                        <View style={{ flex: 1, marginLeft: 10 }}>
                          <View style={styles.prodGroupTitleRow}>
                            <Text style={styles.prodGroupTitle} numberOfLines={1}>
                              {prod.title}
                            </Text>
                            <View
                              style={[
                                styles.prodStatusBadge,
                                prod.status === 'AVAILABLE'
                                  ? styles.prodStatusAvailable
                                  : prod.status === 'RESERVED_IN_TRADE'
                                  ? styles.prodStatusReserved
                                  : styles.prodStatusSold,
                              ]}
                            >
                              <Text style={styles.prodStatusText}>
                                {prod.status === 'AVAILABLE' ? 'Faol' : prod.status === 'RESERVED_IN_TRADE' ? 'Savdoda' : 'Sotildi'}
                              </Text>
                            </View>
                          </View>
                          <Text style={styles.prodGroupPrice}>{formatPrice(prod.price)}</Text>
                          <Text style={styles.prodGroupCategory}>
                            📁 {prod.category} • {prod.productType === 'ONLINE' ? '🌐 Onlayn' : '📦 Jismoniy'}
                          </Text>
                        </View>
                        <Ionicons name="eye-outline" size={18} color={THEME.colors.textSecondary} />
                      </TouchableOpacity>

                      {/* Inquiries Section Under Product */}
                      <View style={styles.inquiriesSection}>
                        <View style={styles.inquiriesHeaderRow}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Ionicons name="chatbubble-ellipses-outline" size={16} color={THEME.colors.primary} />
                            <Text style={styles.inquiriesHeaderTitle}>
                              {t.chatsForThisProduct || 'Ushbu mahsulot bo\'yicha xabarlar'} ({prodChats.length})
                            </Text>
                          </View>
                          {prodChats.length > 0 && (
                            <View style={styles.inquiriesCountPill}>
                              <Text style={styles.inquiriesCountText}>{prodChats.length} ta xaridor</Text>
                            </View>
                          )}
                        </View>

                        {prodChats.length === 0 ? (
                          <View style={styles.emptyInquiriesBox}>
                            <Text style={styles.emptyInquiriesText}>
                              {t.noChatsForProduct || 'Ushbu mahsulotga hali xaridorlar xabar yozmagan.'}
                            </Text>
                          </View>
                        ) : (
                          prodChats.map((chat) => {
                            const buyer = chat.buyer;
                            const chatLastMsg = chat.chatMessages?.[0]?.messageText;
                            const isSafeHold = chat.status === 'MONEY_IN_SAFE_HOLD';

                            return (
                              <TouchableOpacity
                                key={chat.id}
                                style={[styles.buyerInquiryItem, isSafeHold && styles.buyerInquirySafeHold]}
                                onPress={() => openTrade(chat.id)}
                                activeOpacity={0.85}
                              >
                                {/* Buyer Avatar */}
                                {buyer?.avatarUrl ? (
                                  <Image source={{ uri: buyer.avatarUrl }} style={styles.inquiryBuyerAvatar} />
                                ) : (
                                  <View style={[styles.inquiryBuyerAvatar, styles.chatAvatarPlaceholder]}>
                                    <Text style={styles.inquiryBuyerInitial}>
                                      {buyer?.fullName?.charAt(0) || 'X'}
                                    </Text>
                                  </View>
                                )}

                                {/* Buyer & Chat Info */}
                                <View style={{ flex: 1, marginLeft: 10 }}>
                                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <Text style={styles.inquiryBuyerName} numberOfLines={1}>
                                      {buyer?.fullName || 'Xaridor'}
                                    </Text>
                                    <Text style={styles.inquiryPriceTag}>
                                      {formatPrice(chat.agreedPrice)}
                                    </Text>
                                  </View>

                                  {/* Status Badge */}
                                  <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 3, gap: 6 }}>
                                    <View style={[styles.inquiryStatusPill, { backgroundColor: chat.banner?.badgeBg || '#F1F5F9' }]}>
                                      <Text style={[styles.inquiryStatusText, { color: chat.banner?.badgeText || '#475569' }]}>
                                        {chat.banner?.title || chat.status}
                                      </Text>
                                    </View>
                                    {chat.banner?.canShip && (
                                      <View style={styles.shipReadyBadge}>
                                        <Ionicons name="cube" size={11} color="#059669" />
                                        <Text style={styles.shipReadyText}>Jo'natishga tayyor</Text>
                                      </View>
                                    )}
                                  </View>

                                  {/* Message preview */}
                                  <Text style={styles.inquiryMessagePreview} numberOfLines={1}>
                                    {chatLastMsg ? `💬 ${chatLastMsg}` : `ℹ️ ${chat.banner?.message || 'Chatni ochish'}`}
                                  </Text>
                                </View>

                                <Ionicons name="chatbubble-ellipses" size={18} color={THEME.colors.primary} />
                              </TouchableOpacity>
                            );
                          })
                        )}
                      </View>
                    </View>
                  );
                }}
              />
            )}
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}
