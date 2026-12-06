import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { router } from 'expo-router';
import { Product } from '../types';
import { api } from '../api/client';
import { useAuth } from './AuthContext';
import { useShopData } from './ShopDataContext';
import { useInbox } from './InboxContext';
import { listenForTradeTaps } from '../utils/pushNotifications';
import { useTranslation } from '../locales/i18n';

import { LocationPickerModal } from '../components/LocationPickerModal';
import { AddProductModal } from '../components/AddProductModal';
import { ReportModal } from '../components/ReportModal';
import { WalletModal } from '../components/WalletModal';
import { AdminDisputeModal } from '../components/AdminDisputeModal';
import { NotificationModal } from '../components/NotificationModal';
import { AuthModal } from '../components/AuthModal';
import { EditProfileModal } from '../components/EditProfileModal';

// App-wide overlay modals, mounted once in the root layout so any screen can
// open them. Product, seller and trade screens are routes (src/app/product|
// seller|trade/[id].tsx) so they can be deep-linked; open* pushes them.
// Screen-local modals (e.g. FilterModal) stay in their screen.
interface AppModalsContextValue {
  openAuth: () => void;
  openWallet: () => void;
  /** Pass a product to open the form in edit mode. */
  openAddProduct: (product?: Product) => void;
  openLocationPicker: () => void;
  openAdmin: () => void;
  openNotifications: () => void;
  openEditProfile: () => void;
  openReport: (tradeSessionId: string) => void;
  openProduct: (product: Product) => void;
  openSeller: (sellerId: string) => void;
  openTrade: (tradeId: string) => void;
  /** Product last opened from a list, so the product route can skip a fetch. */
  getCachedProduct: (productId: string) => Product | null;
  /** Starts a trade for the signed-in buyer; returns its id, or null on failure. */
  startTrade: (product: Product, agreedPrice: number) => Promise<string | null>;
}

const AppModalsContext = createContext<AppModalsContextValue | undefined>(undefined);

export function AppModalsProvider({ children }: { children: React.ReactNode }) {
  const { currentUser } = useAuth();
  const { t } = useTranslation();
  const { fetchUserTrades, fetchMyProducts, notifyProductsChanged } = useShopData();
  const { refreshInbox } = useInbox();

  const [authVisible, setAuthVisible] = useState(false);
  const [walletVisible, setWalletVisible] = useState(false);
  const [addProductVisible, setAddProductVisible] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [locationVisible, setLocationVisible] = useState(false);
  const [adminVisible, setAdminVisible] = useState(false);
  const [notificationsVisible, setNotificationsVisible] = useState(false);
  const [editProfileVisible, setEditProfileVisible] = useState(false);
  const [reportTradeId, setReportTradeId] = useState<string | null>(null);
  const productCache = useRef(new Map<string, Product>());

  const openAuth = useCallback(() => setAuthVisible(true), []);
  const openWallet = useCallback(() => setWalletVisible(true), []);
  const openAddProduct = useCallback((p?: Product) => {
    setEditingProduct(p ?? null);
    setAddProductVisible(true);
  }, []);
  const openLocationPicker = useCallback(() => setLocationVisible(true), []);
  const openAdmin = useCallback(() => setAdminVisible(true), []);
  const openNotifications = useCallback(() => setNotificationsVisible(true), []);
  const openEditProfile = useCallback(() => setEditProfileVisible(true), []);
  const openReport = useCallback((id: string) => setReportTradeId(id), []);
  const openProduct = useCallback((p: Product) => {
    productCache.current.set(p.id, p);
    router.push(`/product/${p.id}`);
  }, []);
  const openSeller = useCallback((id: string) => router.push(`/seller/${id}`), []);
  const openTrade = useCallback((id: string) => router.push(`/trade/${id}`), []);
  const getCachedProduct = useCallback((id: string) => productCache.current.get(id) ?? null, []);

  const userId = currentUser?.id;
  const startTrade = useCallback(
    async (product: Product, agreedPrice: number) => {
      if (!userId) return null;
      try {
        const trade = await api.startTrade({ productId: product.id, buyerId: userId, agreedPrice });
        return trade.id as string;
      } catch (err: any) {
        alert(`${t.tradeStartFailed}: ${err.message}`);
        return null;
      }
    },
    [userId, t],
  );

  // Tapping a push notification opens that trade's chat (signed-in users only).
  useEffect(() => {
    if (!userId) return;
    return listenForTradeTaps(openTrade);
  }, [userId, openTrade]);

  const value = useMemo(
    () => ({
      openAuth,
      openWallet,
      openAddProduct,
      openLocationPicker,
      openAdmin,
      openNotifications,
      openEditProfile,
      openReport,
      openProduct,
      openSeller,
      openTrade,
      getCachedProduct,
      startTrade,
    }),
    [
      openAuth,
      openWallet,
      openAddProduct,
      openLocationPicker,
      openAdmin,
      openNotifications,
      openEditProfile,
      openReport,
      openProduct,
      openSeller,
      openTrade,
      getCachedProduct,
      startTrade,
    ],
  );

  return (
    <AppModalsContext.Provider value={value}>
      {children}

      <LocationPickerModal visible={locationVisible} onClose={() => setLocationVisible(false)} />

      <EditProfileModal visible={editProfileVisible} onClose={() => setEditProfileVisible(false)} />

      <AddProductModal
        visible={addProductVisible}
        editingProduct={editingProduct}
        onClose={() => {
          setAddProductVisible(false);
          setEditingProduct(null);
        }}
        onProductCreated={() => {
          notifyProductsChanged();
          fetchMyProducts();
        }}
      />

      <ReportModal
        tradeSessionId={reportTradeId}
        visible={Boolean(reportTradeId)}
        onClose={() => setReportTradeId(null)}
        onReportFiled={fetchUserTrades}
      />

      <WalletModal visible={walletVisible} onClose={() => setWalletVisible(false)} />

      <AdminDisputeModal visible={adminVisible} onClose={() => setAdminVisible(false)} />

      <NotificationModal
        visible={notificationsVisible}
        onClose={() => {
          setNotificationsVisible(false);
          refreshInbox();
        }}
        onSelectNotification={(linkId) => {
          if (linkId) openTrade(linkId);
        }}
      />

      <AuthModal visible={authVisible} onClose={() => setAuthVisible(false)} />
    </AppModalsContext.Provider>
  );
}

export function useAppModals() {
  const ctx = useContext(AppModalsContext);
  if (!ctx) throw new Error('useAppModals must be used within AppModalsProvider');
  return ctx;
}
