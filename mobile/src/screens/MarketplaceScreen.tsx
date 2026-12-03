import React, { useState, useEffect, useRef } from 'react';
import { Text, View, SafeAreaView, ScrollView, RefreshControl, TouchableOpacity, ActivityIndicator } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { THEME } from '../theme';
import { Product } from '../types';
import { api } from '../api/client';
import { SearchBar } from '../components/SearchBar';
import { KingKongGrid } from '../components/KingKongGrid';
import { ProductCard } from '../components/ProductCard';
import { FilterModal, ProductFilters } from '../components/FilterModal';
import { Header } from '../components/Header';
import { useLocation } from '../context/LocationContext';
import { useTranslation } from '../locales/i18n';
import { useShopData } from '../context/ShopDataContext';
import { useAppModals } from '../context/AppModalsContext';
import { styles } from './screenStyles';

const EMPTY_FILTERS: ProductFilters = { minPrice: '', maxPrice: '', condition: '', negotiableOnly: false };

const PRODUCTS_PAGE_SIZE = 30;

export function MarketplaceScreen() {
  const { selectedRegion, selectedDistrict, selectedCity } = useLocation();
  const { t } = useTranslation();
  const { favoriteProductIds, toggleFavorite, productsVersion } = useShopData();
  const { openAuth, openWallet, openLocationPicker, openAdmin, openNotifications, openProduct } = useAppModals();
  // Products & Feed State
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoadingProducts, setIsLoadingProducts] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [hasMoreProducts, setHasMoreProducts] = useState(false);
  const [isLoadingMoreProducts, setIsLoadingMoreProducts] = useState(false);
  // Bumped on every fresh (page 0) fetch so stale responses are dropped.
  const productsRequestId = useRef(0);
  const loadingMoreRef = useRef(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [productTypeFilter, setProductTypeFilter] = useState<'ALL' | 'PHYSICAL' | 'ONLINE'>('ALL');
  const [sortBy, setSortBy] = useState<'newest' | 'price_asc' | 'price_desc'>('newest');
  const [productFilters, setProductFilters] = useState<ProductFilters>(EMPTY_FILTERS);
  const hasActiveFilters =
    !!productFilters.minPrice || !!productFilters.maxPrice || !!productFilters.condition || productFilters.negotiableOnly;

  const [filterModalVisible, setFilterModalVisible] = useState(false);

  // Fetch Products based on all active filters (paged: PRODUCTS_PAGE_SIZE per request)
  const buildProductParams = () => {
    const params: any = {};
    if (searchQuery) params.search = searchQuery;
    if (selectedCategory && selectedCategory !== 'All') params.category = selectedCategory;
    if (productTypeFilter !== 'ALL') params.productType = productTypeFilter;
    if (sortBy) params.sort = sortBy;
    const minPrice = productFilters.minPrice.replace(/\D/g, '');
    const maxPrice = productFilters.maxPrice.replace(/\D/g, '');
    if (minPrice) params.minPrice = minPrice;
    if (maxPrice) params.maxPrice = maxPrice;
    if (productFilters.condition) params.condition = productFilters.condition;
    if (productFilters.negotiableOnly) params.negotiableOnly = 'true';

    // Smart Location Filter parameters
    if (selectedRegion) params.customerRegionId = selectedRegion.id;
    if (selectedDistrict) params.customerDistrictId = selectedDistrict.id;
    if (selectedCity) params.customerCityId = selectedCity.id;
    return params;
  };

  const fetchProducts = async () => {
    const reqId = ++productsRequestId.current;
    try {
      setIsLoadingProducts(true);
      const data = await api.getProducts({ ...buildProductParams(), limit: PRODUCTS_PAGE_SIZE, offset: 0 });
      if (reqId !== productsRequestId.current) return;
      setProducts(data);
      setHasMoreProducts(data.length === PRODUCTS_PAGE_SIZE);
    } catch (err) {
      console.error('Failed to load products:', err);
    } finally {
      if (reqId === productsRequestId.current) {
        setIsLoadingProducts(false);
        setIsRefreshing(false);
      }
    }
  };

  const loadMoreProducts = async () => {
    if (!hasMoreProducts || isLoadingProducts || loadingMoreRef.current) return;
    const reqId = productsRequestId.current;
    loadingMoreRef.current = true;
    setIsLoadingMoreProducts(true);
    try {
      const data = await api.getProducts({
        ...buildProductParams(),
        limit: PRODUCTS_PAGE_SIZE,
        offset: products.length,
      });
      if (reqId !== productsRequestId.current) return; // filters changed meanwhile
      setProducts((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...data.filter((p: Product) => !seen.has(p.id))];
      });
      setHasMoreProducts(data.length === PRODUCTS_PAGE_SIZE);
    } catch (err) {
      console.error('Failed to load more products:', err);
    } finally {
      loadingMoreRef.current = false;
      setIsLoadingMoreProducts(false);
    }
  };

  useEffect(() => {
    fetchProducts();
  }, [searchQuery, selectedCategory, productTypeFilter, sortBy, productFilters, selectedRegion, selectedDistrict, selectedCity, productsVersion]);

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

      <View style={{ flex: 1 }}>
        <ScrollView
          style={styles.feedScroll}
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={200}
          onScroll={({ nativeEvent: { layoutMeasurement, contentOffset, contentSize } }) => {
            if (layoutMeasurement.height + contentOffset.y >= contentSize.height - 600) {
              loadMoreProducts();
            }
          }}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={() => {
                setIsRefreshing(true);
                fetchProducts();
              }}
              colors={[THEME.colors.primary]}
            />
          }
        >
          {/* Taobao Pill Search Bar */}
          <SearchBar
            onSearch={(q) => setSearchQuery(q)}
            onClear={() => setSearchQuery('')}
          />

          {/* King Kong Category Matrix (2x5 Grid) */}
          <KingKongGrid
            selectedCategory={selectedCategory}
            onSelectCategory={(cat) => setSelectedCategory(cat)}
          />

          {/* Filter Chips & Sorting Toolbar */}
          <View style={styles.filterToolbar}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsScroll}>
              {/* Product Type Chips */}
              {(['ALL', 'PHYSICAL', 'ONLINE'] as const).map((type) => {
                const isActive = productTypeFilter === type;
                return (
                  <TouchableOpacity
                    key={type}
                    style={[styles.filterChip, isActive ? styles.filterChipActive : styles.filterChipInactive]}
                    onPress={() => setProductTypeFilter(type)}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.filterChipText, isActive ? styles.filterChipTextActive : styles.filterChipTextInactive]}>
                      {type === 'ALL' ? t.filterAll : type === 'PHYSICAL' ? t.filterPhysical : t.filterDigital}
                    </Text>
                  </TouchableOpacity>
                );
              })}

              <View style={styles.chipDivider} />

              {/* Filter Action Button */}
              <TouchableOpacity
                style={styles.filterActionBtn}
                onPress={() => setFilterModalVisible(true)}
                activeOpacity={0.8}
              >
                <Ionicons
                  name={hasActiveFilters ? 'funnel' : 'funnel-outline'}
                  size={13}
                  color={hasActiveFilters ? THEME.colors.primary : THEME.colors.textDark}
                />
                <Text style={[styles.filterActionText, hasActiveFilters && { color: THEME.colors.primary }]}>
                  {t.filterBtn}
                </Text>
              </TouchableOpacity>

              {/* Sort Action Button */}
              <TouchableOpacity
                style={styles.filterActionBtn}
                onPress={() => {
                  setSortBy((prev) => (prev === 'newest' ? 'price_asc' : prev === 'price_asc' ? 'price_desc' : 'newest'));
                }}
                activeOpacity={0.8}
              >
                <Ionicons name="swap-vertical-outline" size={13} color={THEME.colors.textDark} />
                <Text style={styles.filterActionText}>
                  {sortBy === 'newest' ? t.sortNewest : sortBy === 'price_asc' ? t.sortPriceAsc : t.sortPriceDesc}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>

          {/* Product Feed Header */}
          <View style={styles.feedHeader}>
            <View style={styles.feedTitleRow}>
              <Ionicons name="sparkles" size={17} color={THEME.colors.primary} />
              <Text style={styles.feedHeading}>Explore Discovery Feed</Text>
            </View>
            <TouchableOpacity onPress={() => { setSelectedCategory('All'); setProductTypeFilter('ALL'); }}>
              <Text style={styles.seeAllText}>See all →</Text>
            </TouchableOpacity>
          </View>

          {/* 2-Column Waterfall / Masonry Grid */}
          {isLoadingProducts && !isRefreshing ? (
            <View style={styles.centerLoader}>
              <ActivityIndicator size="large" color={THEME.colors.primary} />
              <Text style={styles.loaderText}>Finding products matching your location...</Text>
            </View>
          ) : products.length === 0 ? (
            <View style={styles.emptyContainer}>
              <Ionicons name="search-outline" size={48} color={THEME.colors.textMuted} />
              <Text style={styles.emptyTitle}>No matching items found</Text>
              <Text style={styles.emptySubtitle}>
                Try clearing your location filter or selecting "All Locations" to see items available nationwide.
              </Text>
            </View>
          ) : (
            <View style={styles.masonryGrid}>
              {/* Column 1 */}
              <View style={styles.column}>
                {products
                  .filter((_, idx) => idx % 2 === 0)
                  .map((item) => (
                    <ProductCard
                      key={item.id}
                      product={item}
                      isFavorite={favoriteProductIds.includes(item.id)}
                      onToggleFavorite={() => toggleFavorite(item.id)}
                      onPress={() => openProduct(item)}
                    />
                  ))}
              </View>

              {/* Column 2 */}
              <View style={styles.column}>
                {products
                  .filter((_, idx) => idx % 2 === 1)
                  .map((item) => (
                    <ProductCard
                      key={item.id}
                      product={item}
                      isFavorite={favoriteProductIds.includes(item.id)}
                      onToggleFavorite={() => toggleFavorite(item.id)}
                      onPress={() => openProduct(item)}
                    />
                  ))}
              </View>
            </View>
          )}

          {isLoadingMoreProducts && (
            <ActivityIndicator style={{ marginVertical: 16 }} color={THEME.colors.primary} />
          )}

          <View style={{ height: 90 }} />
        </ScrollView>
      </View>

      <FilterModal
        visible={filterModalVisible}
        filters={productFilters}
        onApply={setProductFilters}
        onOpenLocation={openLocationPicker}
        onClose={() => setFilterModalVisible(false)}
      />
    </SafeAreaView>
  );
}
