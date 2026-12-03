import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { api, SOCKET_URL } from '../api/client';
import { useAuth } from './AuthContext';
import { useShopData } from './ShopDataContext';
import { TradeSession } from '../types';

// One place for "what needs my attention": unread counts, trades waiting on
// me and money on hold. Owns the app's single user socket (ChatTradeModal
// keeps its own trade-room socket until 5.6). Feeds the tab badges, the bell
// and the "Navbat sizda" action strip.

export type AwaitingAction = 'pay' | 'ship' | 'confirm';

export interface AwaitingTrade {
  trade: TradeSession;
  action: AwaitingAction;
}

interface InboxNotification {
  id: string;
  type?: string | null;
  linkId?: string | null;
  isRead?: boolean;
}

interface InboxContextValue {
  /** Unread in-app notifications (the bell). */
  unreadNotifications: number;
  /** Unread chat messages, keyed by trade id. */
  unreadByTrade: Record<string, number>;
  /** Sum of unreadByTrade (the Savdolarim tab badge). */
  unreadMessagesTotal: number;
  /** Open trades where the next step is mine. */
  awaitingMe: AwaitingTrade[];
  /** UZS of trades currently held in the safe. */
  heldTotal: number;
  /** Clears a trade's unread messages, locally and on the server. */
  markTradeSeen: (tradeId: string) => void;
  /** Re-reads notifications from the server (e.g. after the list was read). */
  refreshInbox: () => void;
}

const InboxContext = createContext<InboxContextValue | undefined>(undefined);

const EMPTY: InboxContextValue = {
  unreadNotifications: 0,
  unreadByTrade: {},
  unreadMessagesTotal: 0,
  awaitingMe: [],
  heldTotal: 0,
  markTradeSeen: () => {},
  refreshInbox: () => {},
};

function awaitingAction(trade: TradeSession): AwaitingAction | null {
  const b = trade.banner;
  if (!b) return null;
  if (b.canDeposit) return 'pay';
  if (b.canShip) return 'ship';
  if (b.canConfirmReceived && trade.shippedAt) return 'confirm';
  return null;
}

export function InboxProvider({ children }: { children: React.ReactNode }) {
  const { currentUser, token } = useAuth();
  const { userTrades, fetchUserTrades } = useShopData();
  const userId = currentUser?.id ?? null;

  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [unreadByTrade, setUnreadByTrade] = useState<Record<string, number>>({});
  const notifsRef = useRef<InboxNotification[] | null>(null);
  const loadRef = useRef<Promise<InboxNotification[]> | null>(null);

  const loadNotifications = useCallback(async (): Promise<InboxNotification[]> => {
    if (!userId) return [];
    const job = (async () => {
      try {
        const data = await api.getNotifications(userId);
        const list: InboxNotification[] = data.notifications ?? [];
        notifsRef.current = list;
        const byTrade: Record<string, number> = {};
        for (const n of list) {
          if (!n.isRead && n.type === 'NEW_MESSAGE' && n.linkId) {
            byTrade[n.linkId] = (byTrade[n.linkId] ?? 0) + 1;
          }
        }
        setUnreadNotifications(data.unreadCount ?? 0);
        setUnreadByTrade(byTrade);
        return list;
      } catch {
        return notifsRef.current ?? [];
      } finally {
        loadRef.current = null;
      }
    })();
    loadRef.current = job;
    return job;
  }, [userId]);

  // Sign-in: seed counts and trades. Sign-out: drop everything.
  useEffect(() => {
    notifsRef.current = null;
    setUnreadNotifications(0);
    setUnreadByTrade({});
    if (!userId) return;
    void loadNotifications();
    void fetchUserTrades();
  }, [userId, loadNotifications, fetchUserTrades]);

  // Bursts of socket events (a chat flurry) collapse into one re-read.
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleSync = useCallback(
    (withTrades: boolean) => {
      if (syncTimer.current) clearTimeout(syncTimer.current);
      syncTimer.current = setTimeout(() => {
        syncTimer.current = null;
        void loadNotifications();
        if (withTrades) void fetchUserTrades();
      }, 400);
    },
    [loadNotifications, fetchUserTrades],
  );
  useEffect(() => () => {
    if (syncTimer.current) clearTimeout(syncTimer.current);
  }, []);

  // The one user socket. Reconnects when the token changes.
  useEffect(() => {
    if (!userId || !token) return;
    const socket: Socket = io(SOCKET_URL, { auth: { token } });
    socket.on('connect', () => socket.emit('join_user'));
    socket.on('notification', (payload: { tradeId?: string; tradeSessionId?: string } = {}) => {
      // Optimistic bump so the badge pops now; the re-read below corrects it.
      setUnreadNotifications((n) => n + 1);
      const chatTradeId = payload.tradeSessionId;
      if (chatTradeId) {
        setUnreadByTrade((m) => ({ ...m, [chatTradeId]: (m[chatTradeId] ?? 0) + 1 }));
      }
      scheduleSync(Boolean(payload.tradeId || payload.tradeSessionId));
    });
    return () => {
      socket.emit('leave_user');
      socket.disconnect();
    };
  }, [userId, token, scheduleSync]);

  const markTradeSeen = useCallback(
    (tradeId: string) => {
      if (!userId || !tradeId) return;
      setUnreadByTrade((m) => {
        if (!m[tradeId]) return m;
        const next = { ...m };
        delete next[tradeId];
        return next;
      });
      void (async () => {
        const list = notifsRef.current ?? (await (loadRef.current ?? loadNotifications()));
        const ids = list
          .filter((n) => !n.isRead && n.type === 'NEW_MESSAGE' && n.linkId === tradeId)
          .map((n) => n.id);
        if (ids.length === 0) return;
        for (const n of list) if (ids.includes(n.id)) n.isRead = true;
        setUnreadNotifications((c) => Math.max(0, c - ids.length));
        setUnreadByTrade((m) => {
          if (!m[tradeId]) return m;
          const next = { ...m };
          delete next[tradeId];
          return next;
        });
        await Promise.all(ids.map((id) => api.markNotificationsRead(userId, id).catch(() => {})));
      })();
    },
    [userId, loadNotifications],
  );

  const refreshInbox = useCallback(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const awaitingMe = useMemo(() => {
    if (!userId) return [];
    const out: AwaitingTrade[] = [];
    for (const trade of userTrades) {
      const action = awaitingAction(trade);
      if (action) out.push({ trade, action });
    }
    return out;
  }, [userTrades, userId]);

  const heldTotal = useMemo(
    () =>
      userId
        ? userTrades
            .filter((t) => t.status === 'MONEY_IN_SAFE_HOLD')
            .reduce((sum, t) => sum + (Number(t.agreedPrice) || 0), 0)
        : 0,
    [userTrades, userId],
  );

  const unreadMessagesTotal = useMemo(
    () => Object.values(unreadByTrade).reduce((a, b) => a + b, 0),
    [unreadByTrade],
  );

  const value = useMemo<InboxContextValue>(
    () => ({
      unreadNotifications,
      unreadByTrade,
      unreadMessagesTotal,
      awaitingMe,
      heldTotal,
      markTradeSeen,
      refreshInbox,
    }),
    [unreadNotifications, unreadByTrade, unreadMessagesTotal, awaitingMe, heldTotal, markTradeSeen, refreshInbox],
  );

  return <InboxContext.Provider value={value}>{children}</InboxContext.Provider>;
}

/** Inbox signals; outside the provider (e.g. /dev-ui previews) everything reads as empty. */
export function useInbox(): InboxContextValue {
  return useContext(InboxContext) ?? EMPTY;
}
