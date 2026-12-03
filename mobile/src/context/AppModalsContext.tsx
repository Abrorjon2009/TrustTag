import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Product } from '../types';
import { api } from '../api/client';
import { useAuth } from './AuthContext';
import { useShopData } from './ShopDataContext';
import { listenForTradeTaps } from '../utils/pushNotifications';

import { LocationPickerModal } from '../components/LocationPickerModal';
import { ProductDetailModal } from '../components/ProductDetailModal';
import { AddProductModal } from '../components/AddProductModal';
import { ChatTradeModal } from '../components/ChatTradeModal';
import { ReportModal } from '../components/ReportModal';
import { WalletModal } from '../components/WalletModal';
import { AdminDisputeModal } from '../components/AdminDisputeModal';
import { NotificationModal } from '../components/NotificationModal';
import { AuthModal } from '../components/AuthModal';
import { SellerProfileModal } from '../components/SellerProfileModal';
import { EditProfileModal } from '../components/EditProfileModal';

// App-wide overlay modals, mounted once in the root layout so any screen can
// open them. Screen-local modals (e.g. FilterModal) stay in their screen.
interface AppModalsContextValue {
  openAuth: () => void;
  openWallet: () => void;
  openAddProduct: () => void;
  openLocationPicker: () => void;
  openAdmin: () => void;
  openNotifications: () => void;
  openEditProfile: () => void;
  openProduct: (product: Product) => void;
  openSeller: (sellerId: string) => void;
  openTrade: (tradeId: string) => void;
}

const AppModalsContext = createContext<AppModalsContextValue | undefined>(undefined);

export function AppModalsProvider({ children }: { children: React.ReactNode }) {
  const { currentUser } = useAuth();
  const { fetchUserTrades, fetchMyProducts, notifyProductsChanged } = useShopData();

  const [authVisible, setAuthVisible] = useState(false);
  const [walletVisible, setWalletVisible] = useState(false);
  const [addProductVisible, setAddProductVisible] = useState(false);
  const [locationVisible, setLocationVisible] = useState(false);
  const [adminVisible, setAdminVisible] = useState(false);
  const [notificationsVisible, setNotificationsVisible] = useState(false);
  const [editProfileVisible, setEditProfileVisible] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [sellerProfileId, setSellerProfileId] = useState<string | null>(null);
  const [activeTradeId, setActiveTradeId] = useState<string | null>(null);
  const [reportTradeId, setReportTradeId] = useState<string | null>(null);

  // Tapping a push notification opens that trade's chat (signed-in users only).
  useEffect(() => {
    if (!currentUser?.id) return;
    return listenForTradeTaps((tradeId) => setActiveTradeId(tradeId));
  }, [currentUser?.id]);

  const handleStartTrade = async (product: Product, agreedPrice: number) => {
    if (!currentUser) return;
    try {
      const trade = await api.startTrade({
        productId: product.id,
        buyerId: currentUser.id,
        agreedPrice,
      });
      setSelectedProduct(null);
      setActiveTradeId(trade.id);
    } catch (err: any) {
      alert(`Could not start trade: ${err.message}`);
    }
  };

  const openAuth = useCallback(() => setAuthVisible(true), []);
  const openWallet = useCallback(() => setWalletVisible(true), []);
  const openAddProduct = useCallback(() => setAddProductVisible(true), []);
  const openLocationPicker = useCallback(() => setLocationVisible(true), []);
  const openAdmin = useCallback(() => setAdminVisible(true), []);
  const openNotifications = useCallback(() => setNotificationsVisible(true), []);
  const openEditProfile = useCallback(() => setEditProfileVisible(true), []);
  const openProduct = useCallback((p: Product) => setSelectedProduct(p), []);
  const openSeller = useCallback((id: string) => setSellerProfileId(id), []);
  const openTrade = useCallback((id: string) => setActiveTradeId(id), []);

  const value = useMemo(
    () => ({
      openAuth,
      openWallet,
      openAddProduct,
      openLocationPicker,
      openAdmin,
      openNotifications,
      openEditProfile,
      openProduct,
      openSeller,
      openTrade,
    }),
    [
      openAuth,
      openWallet,
      openAddProduct,
      openLocationPicker,
      openAdmin,
      openNotifications,
      openEditProfile,
      openProduct,
      openSeller,
      openTrade,
    ],
  );

  return (
    <AppModalsContext.Provider value={value}>
      {children}

      <LocationPickerModal visible={locationVisible} onClose={() => setLocationVisible(false)} />

      <ProductDetailModal
        product={selectedProduct}
        visible={Boolean(selectedProduct)}
        onClose={() => setSelectedProduct(null)}
        onStartTrade={handleStartTrade}
        onOpenSellerProfile={(id) => setSellerProfileId(id)}
        onRequireAuth={() => setAuthVisible(true)}
      />

      <SellerProfileModal
        sellerId={sellerProfileId}
        visible={Boolean(sellerProfileId)}
        onClose={() => setSellerProfileId(null)}
        onSelectProduct={setSelectedProduct}
      />

      <EditProfileModal visible={editProfileVisible} onClose={() => setEditProfileVisible(false)} />

      <AddProductModal
        visible={addProductVisible}
        onClose={() => setAddProductVisible(false)}
        onProductCreated={() => {
          notifyProductsChanged();
          fetchMyProducts();
        }}
      />

      <ChatTradeModal
        tradeId={activeTradeId}
        visible={Boolean(activeTradeId)}
        onClose={() => {
          setActiveTradeId(null);
          fetchUserTrades();
          fetchMyProducts();
        }}
        onOpenReport={(tId) => setReportTradeId(tId)}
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
        onClose={() => setNotificationsVisible(false)}
        onSelectNotification={(linkId) => {
          if (linkId) setActiveTradeId(linkId);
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
