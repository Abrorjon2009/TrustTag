import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Product, TradeSession } from '../types';
import { api } from '../api/client';
import { useAuth } from './AuthContext';

// Signed-in user's data shared by several tabs and modals: favorites, profile,
// trades and own listings. Marketplace feed state stays in its screen; other
// screens ask it to refetch via `productsVersion` / `notifyProductsChanged`.
interface ShopDataContextValue {
  favoriteProductIds: string[];
  favoriteProducts: Product[];
  fetchFavorites: () => Promise<void>;
  toggleFavorite: (productId: string) => Promise<void>;

  userProfileData: any;
  fetchUserProfile: () => Promise<void>;

  userTrades: TradeSession[];
  isLoadingTrades: boolean;
  fetchUserTrades: () => Promise<void>;

  myProducts: Product[];
  isLoadingMyProducts: boolean;
  fetchMyProducts: () => Promise<void>;

  productsVersion: number;
  notifyProductsChanged: () => void;
}

const ShopDataContext = createContext<ShopDataContextValue | undefined>(undefined);

export function ShopDataProvider({ children }: { children: React.ReactNode }) {
  const { currentUser } = useAuth();
  const userId = currentUser?.id;

  const [favoriteProductIds, setFavoriteProductIds] = useState<string[]>([]);
  const [favoriteProducts, setFavoriteProducts] = useState<Product[]>([]);
  const [userProfileData, setUserProfileData] = useState<any>(null);
  const [userTrades, setUserTrades] = useState<TradeSession[]>([]);
  const [isLoadingTrades, setIsLoadingTrades] = useState(false);
  const [myProducts, setMyProducts] = useState<Product[]>([]);
  const [isLoadingMyProducts, setIsLoadingMyProducts] = useState(false);
  const [productsVersion, setProductsVersion] = useState(0);

  const fetchFavorites = useCallback(async () => {
    if (!userId) return;
    try {
      const favs = await api.getFavorites(userId);
      setFavoriteProducts(favs);
      setFavoriteProductIds(favs.map((f: any) => f.id));
    } catch (err) {
      console.error('Failed to load favorites:', err);
    }
  }, [userId]);

  const toggleFavorite = useCallback(
    async (productId: string) => {
      if (!userId) return;
      try {
        const res = await api.toggleFavorite(userId, productId);
        setFavoriteProductIds((prev) =>
          res.isFavorite ? [...prev, productId] : prev.filter((id) => id !== productId),
        );
        fetchFavorites();
      } catch (err) {
        console.error('Toggle favorite error:', err);
      }
    },
    [userId, fetchFavorites],
  );

  const fetchUserProfile = useCallback(async () => {
    if (!userId) return;
    try {
      setUserProfileData(await api.getUserProfile(userId));
    } catch (err) {
      console.error('Failed to load user profile:', err);
    }
  }, [userId]);

  const fetchUserTrades = useCallback(async () => {
    if (!userId) return;
    try {
      setIsLoadingTrades(true);
      setUserTrades(await api.getUserTrades(userId));
    } catch (err) {
      console.error('Failed to fetch trades:', err);
    } finally {
      setIsLoadingTrades(false);
    }
  }, [userId]);

  const fetchMyProducts = useCallback(async () => {
    if (!userId) return;
    try {
      setIsLoadingMyProducts(true);
      setMyProducts(await api.getSellerProducts(userId));
    } catch (err) {
      console.error('Failed to fetch seller products:', err);
    } finally {
      setIsLoadingMyProducts(false);
    }
  }, [userId]);

  const notifyProductsChanged = useCallback(() => setProductsVersion((v) => v + 1), []);

  // Load on sign-in; drop the previous user's data on sign-out / account switch.
  useEffect(() => {
    if (userId) {
      fetchFavorites();
      fetchUserProfile();
      return;
    }
    /* eslint-disable react-hooks/set-state-in-effect -- reset on sign-out */
    setFavoriteProductIds([]);
    setFavoriteProducts([]);
    setUserProfileData(null);
    setUserTrades([]);
    setMyProducts([]);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [userId, fetchFavorites, fetchUserProfile]);

  const value = useMemo(
    () => ({
      favoriteProductIds,
      favoriteProducts,
      fetchFavorites,
      toggleFavorite,
      userProfileData,
      fetchUserProfile,
      userTrades,
      isLoadingTrades,
      fetchUserTrades,
      myProducts,
      isLoadingMyProducts,
      fetchMyProducts,
      productsVersion,
      notifyProductsChanged,
    }),
    [
      favoriteProductIds,
      favoriteProducts,
      fetchFavorites,
      toggleFavorite,
      userProfileData,
      fetchUserProfile,
      userTrades,
      isLoadingTrades,
      fetchUserTrades,
      myProducts,
      isLoadingMyProducts,
      fetchMyProducts,
      productsVersion,
      notifyProductsChanged,
    ],
  );

  return <ShopDataContext.Provider value={value}>{children}</ShopDataContext.Provider>;
}

export function useShopData() {
  const ctx = useContext(ShopDataContext);
  if (!ctx) throw new Error('useShopData must be used within ShopDataProvider');
  return ctx;
}
