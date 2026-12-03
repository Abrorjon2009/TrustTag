import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import Animated, {
  FadeInDown,
  interpolate,
  Extrapolation,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { StatusBar } from 'expo-status-bar';
import { Product } from '../types';
import { api } from '../api/client';
import { SearchBar } from '../components/SearchBar';
import { ProductCard } from '../components/ProductCard';
import { FilterModal, ProductFilters } from '../components/FilterModal';
import { Header } from '../components/Header';
import { ActionStrip } from '../components/ActionStrip';
import { Chip, EmptyState, Screen, Skeleton, Text } from '../components/ui';
import { Icon, motion, useTheme } from '../design';
import { useLocation } from '../context/LocationContext';
import { useTranslation } from '../locales/i18n';
import { useShopData } from '../context/ShopDataContext';
import { useAppModals } from '../context/AppModalsContext';

const EMPTY_FILTERS: ProductFilters = { minPrice: '', maxPrice: '', condition: '', negotiableOnly: false };

const PRODUCTS_PAGE_SIZE = 30;

/** Height of the top bar; the feed scrolls it away and the search bar sticks in its place. */
const HEADER_HEIGHT = 56;

/** Category ids are what the API stores; labels come from i18n. */
const CATEGORIES = [
  { id: 'All', key: 'catAll' },
  { id: 'Electronics', key: 'catElectronics' },
  { id: 'Phones & Tablets', key: 'catPhones' },
  { id: 'Computers', key: 'catLaptops' },
  { id: 'Gaming & Digital Accounts', key: 'catGaming' },
  { id: 'Online Only', key: 'catDigital' },
  { id: 'Home & Appliances', key: 'catHome' },
  { id: 'Clothing & Accessories', key: 'catFashion' },
  { id: 'Vehicles & Parts', key: 'catMotors' },
] as const;

const SKELETON_ROWS = [0, 1, 2];

export function MarketplaceScreen() {
  const { selectedRegion, selectedDistrict, selectedCity, displayLocationName } = useLocation();
  const { t } = useTranslation();
  const { colors, space } = useTheme();
  const reduceMotion = motion.useReducedMotion();
  const { favoriteProductIds, toggleFavorite, productsVersion } = useShopData();
  const { openAuth, openLocationPicker, openAdmin, openNotifications, openProduct } = useAppModals();
  // Products & Feed State
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoadingProducts, setIsLoadingProducts] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [hasMoreProducts, setHasMoreProducts] = useState(false);
  const [isLoadingMoreProducts, setIsLoadingMoreProducts] = useState(false);
  // Bumped on every fresh (page 0) fetch so stale responses are dropped.
  const productsRequestId = useRef(0);
  const loadingMoreRef = useRef(false);
  // Bumped on each fresh result so the first cards replay their entrance.
  const [feedEpoch, setFeedEpoch] = useState(0);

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
      setFeedEpoch((e) => e + 1);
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

  // The scroll handler runs on the UI thread; it reaches the latest loadMoreProducts through this ref.
  const loadMoreLatest = useRef(loadMoreProducts);
  loadMoreLatest.current = loadMoreProducts;
  const onNearEnd = useCallback(() => {
    loadMoreLatest.current();
  }, []);

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
      if (e.layoutMeasurement.height + e.contentOffset.y >= e.contentSize.height - 600) {
        scheduleOnRN(onNearEnd);
      }
    },
  });

  // Top bar folds away over its own height: the wordmark fades, the sticky search takes the top.
  const headerStyle = useAnimatedStyle(() => {
    const y = Math.max(scrollY.value, 0);
    return {
      height: interpolate(y, [0, HEADER_HEIGHT], [HEADER_HEIGHT, 0], Extrapolation.CLAMP),
      opacity: interpolate(y, [0, HEADER_HEIGHT * 0.6], [1, 0], Extrapolation.CLAMP),
    };
  });

  const shortLocation = displayLocationName
    ? displayLocationName.split('•')[0].trim().replace(/ City| Viloyati| Viloyat/g, '')
    : t.allUzbekistan;

  const sortLabel = sortBy === 'newest' ? t.sortNewest : sortBy === 'price_asc' ? t.sortPriceAsc : t.sortPriceDesc;

  const renderCard = (item: Product, index: number) => {
    const card = (
      <ProductCard
        product={item}
        isFavorite={favoriteProductIds.includes(item.id)}
        onToggleFavorite={() => toggleFavorite(item.id)}
        onPress={() => openProduct(item)}
      />
    );
    if (reduceMotion || index >= motion.listEnter.maxItems) {
      return <View key={item.id}>{card}</View>;
    }
    return (
      <Animated.View
        key={`${feedEpoch}-${item.id}`}
        entering={FadeInDown.delay(index * motion.listEnter.stagger).duration(motion.duration.base)}
      >
        {card}
      </Animated.View>
    );
  };

  const renderGrid = () => {
    if (isLoadingProducts && !isRefreshing && products.length === 0) {
      return (
        <View style={[styles.grid, { paddingHorizontal: space.lg, gap: space.md }]} accessibilityLabel={t.loadingProducts}>
          {[0, 1].map((col) => (
            <View key={col} style={[styles.column, { gap: space.xl }]}>
              {SKELETON_ROWS.map((row) => (
                <View key={row} style={{ gap: space.sm }}>
                  <View style={styles.skeletonPhoto}>
                    <Skeleton height="100%" radius={12} />
                  </View>
                  <Skeleton width="45%" height={16} />
                  <Skeleton width="80%" height={12} />
                </View>
              ))}
            </View>
          ))}
        </View>
      );
    }
    if (products.length === 0) {
      return <EmptyState icon="search" title={t.noMatchingTitle} message={t.noMatchingSub} />;
    }
    return (
      <View style={[styles.grid, { paddingHorizontal: space.lg, gap: space.md }]}>
        {[0, 1].map((col) => (
          <View key={col} style={[styles.column, { gap: space.xl }]}>
            {products.map((item, idx) => (idx % 2 === col ? renderCard(item, idx) : null))}
          </View>
        ))}
      </View>
    );
  };

  return (
    <Screen edges={['top']}>
      <StatusBar style="dark" />

      <Animated.View style={[styles.headerWrap, headerStyle]}>
        <Header
          onOpenAdmin={() => openAdmin()}
          onOpenNotifications={() => openNotifications()}
          onOpenAuth={() => openAuth()}
        />
      </Animated.View>

      <Animated.ScrollView
        style={styles.flex}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={onScroll}
        stickyHeaderIndices={[1]}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => {
              setIsRefreshing(true);
              fetchProducts();
            }}
            tintColor={colors.ink}
            colors={[colors.ink]}
          />
        }
      >
        {/* 0 — trades waiting on me (hidden when none); stays out of the sticky area */}
        <ActionStrip />

        {/* 1 — sticky search */}
        <SearchBar value={searchQuery} onSearch={(q) => setSearchQuery(q)} onClear={() => setSearchQuery('')} />

        {/* 2 — categories */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.chipRow, { paddingHorizontal: space.lg, gap: space.sm, paddingTop: space.xs }]}
        >
          {CATEGORIES.map((cat) => (
            <Chip
              key={cat.id}
              label={t[cat.key]}
              selected={selectedCategory === cat.id}
              onPress={() => setSelectedCategory(cat.id)}
            />
          ))}
        </ScrollView>

        {/* 3 — type, filters, sort */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.chipRow, { paddingHorizontal: space.lg, gap: space.sm, paddingTop: space.sm }]}
        >
          {(['ALL', 'PHYSICAL', 'ONLINE'] as const).map((kind) => (
            <Chip
              key={kind}
              label={kind === 'ALL' ? t.filterAll : kind === 'PHYSICAL' ? t.filterPhysical : t.filterDigital}
              selected={productTypeFilter === kind}
              onPress={() => setProductTypeFilter(kind)}
            />
          ))}
          <View style={[styles.divider, { backgroundColor: colors.line }]} />
          <Chip
            icon="filter"
            label={t.filterBtn}
            selected={hasActiveFilters}
            onPress={() => setFilterModalVisible(true)}
          />
          <Chip
            icon="chevron-down"
            label={sortLabel}
            selected={sortBy !== 'newest'}
            onPress={() =>
              setSortBy((prev) => (prev === 'newest' ? 'price_asc' : prev === 'price_asc' ? 'price_desc' : 'newest'))
            }
          />
        </ScrollView>

        {/* 4 — "New in <city>" with the city as a link to the location picker */}
        <View style={[styles.headingRow, { paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.sm }]}>
          <Text variant="heading" style={styles.flexShrink} numberOfLines={1}>
            {t.feedNew}
          </Text>
          <Pressable
            onPress={() => openLocationPicker()}
            accessibilityRole="button"
            accessibilityLabel={`${t.hdrLocation}: ${shortLocation}`}
            style={[styles.cityLink, { gap: space.xs }]}
          >
            <Text variant="label" numberOfLines={1} style={styles.cityText}>
              {shortLocation}
            </Text>
            <Icon name="chevron-down" size={16} color={colors.ink} />
          </Pressable>
        </View>

        {/* 5 — the feed */}
        {renderGrid()}

        {isLoadingMoreProducts && <ActivityIndicator style={{ marginVertical: space.lg }} color={colors.ink} />}

        <View style={{ height: 90 }} />
      </Animated.ScrollView>

      <FilterModal
        visible={filterModalVisible}
        filters={productFilters}
        onApply={setProductFilters}
        onOpenLocation={openLocationPicker}
        onClose={() => setFilterModalVisible(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  flexShrink: { flexShrink: 1 },
  headerWrap: { overflow: 'hidden' },
  chipRow: { alignItems: 'center' },
  divider: { width: 1, height: 24, marginHorizontal: 4 },
  headingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  cityLink: { minHeight: 48, flexDirection: 'row', alignItems: 'center', flexShrink: 0, maxWidth: '50%' },
  cityText: { textDecorationLine: 'underline', flexShrink: 1 },
  grid: { flexDirection: 'row', alignItems: 'flex-start' },
  column: { flex: 1 },
  skeletonPhoto: { width: '100%', aspectRatio: 1 },
});
