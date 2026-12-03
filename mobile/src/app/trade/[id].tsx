import React, { useEffect } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { ChatTradeModal } from '../../components/ChatTradeModal';
import { useAuth } from '../../context/AuthContext';
import { useShopData } from '../../context/ShopDataContext';
import { useAppModals } from '../../context/AppModalsContext';
import { useInbox } from '../../context/InboxContext';
import { closeModalRoute } from '../../utils/navigation';

// Deep link: trusttag://trade/<id> (also the push-notification tap target).
export default function TradeRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { currentUser, isLoading } = useAuth();
  const { fetchUserTrades, fetchMyProducts } = useShopData();
  const { openAuth, openReport } = useAppModals();
  const { markTradeSeen } = useInbox();

  // Trades are private: a signed-out deep link asks the user to sign in.
  useEffect(() => {
    if (isLoading || currentUser) return;
    closeModalRoute();
    openAuth();
  }, [isLoading, currentUser, openAuth]);

  // Opening the chat reads its messages; clear the trade's unread badge.
  useEffect(() => {
    if (id && currentUser) markTradeSeen(id);
  }, [id, currentUser, markTradeSeen]);

  if (!currentUser) return null;

  return (
    <ChatTradeModal
      tradeId={id ?? null}
      visible
      onClose={() => {
        if (id) markTradeSeen(id);
        closeModalRoute();
        fetchUserTrades();
        fetchMyProducts();
      }}
      onOpenReport={openReport}
    />
  );
}
