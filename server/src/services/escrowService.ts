/**
 * Central escrow service — the ONLY place that moves money for trades.
 *
 * Rules every operation follows:
 *  - Runs inside a single prisma.$transaction.
 *  - The trade status check happens INSIDE the transaction as a conditional
 *    `updateMany` (count !== 1 => someone else already moved this trade => abort).
 *  - Balance debits are conditional on the balance being sufficient (`gte`), so
 *    no wallet can go negative even under concurrent requests.
 *  - Ledger entries use deterministic idempotency keys (one lock / release /
 *    refund per trade), so a replay fails on the unique constraint and rolls back.
 *
 * Each operation has a `xxxTx(tx, ...)` form (to compose inside a larger
 * transaction, e.g. dispute resolution) and a wrapper that opens its own one.
 */
import { Prisma } from '@prisma/client';
import { prisma } from '../db';
import { io } from '../index';
import { sendPush } from './pushService';

export const CENTRAL_VAULT_ID = '00000000-0000-0000-0000-000000000000';

export type Tx = Prisma.TransactionClient;

export const TX_OPTIONS = { maxWait: 15000, timeout: 25000 } as const;

export class EscrowError extends Error {
  constructor(public code: string, public httpStatus: number, message: string) {
    super(message);
    this.name = 'EscrowError';
  }
}

/** Send an EscrowError as JSON; returns false if `err` isn't one. */
export function sendEscrowError(res: { status: (n: number) => { json: (b: unknown) => unknown } }, err: unknown): boolean {
  if (err instanceof EscrowError) {
    res.status(err.httpStatus).json({ error: err.message, code: err.code });
    return true;
  }
  return false;
}

export async function ensureVault(tx: Tx) {
  await tx.user.upsert({
    where: { id: CENTRAL_VAULT_ID },
    update: {},
    create: {
      id: CENTRAL_VAULT_ID,
      phoneNumber: '+00000000000',
      fullName: 'TrustTag Central Escrow Vault',
      isAdmin: false,
    },
  });
  return ensureWallet(tx, CENTRAL_VAULT_ID);
}

export async function ensureWallet(tx: Tx, userId: string) {
  return tx.wallet.upsert({
    where: { userId },
    update: {},
    create: { userId, currency: 'UZS' },
  });
}

async function loadTrade(tx: Tx, tradeId: string) {
  const trade = await tx.tradeSession.findUnique({
    where: { id: tradeId },
    include: { product: true },
  });
  if (!trade) throw new EscrowError('TRADE_NOT_FOUND', 404, 'Trade not found');
  return trade;
}

export type TradeWithProduct = Awaited<ReturnType<typeof loadTrade>>;

/** Take `amount` out of the vault's safe-hold, refusing to go negative. */
async function debitVault(tx: Tx, amount: number) {
  const vault = await ensureVault(tx);
  const res = await tx.wallet.updateMany({
    where: { id: vault.id, safeHoldBalance: { gte: amount } },
    data: { safeHoldBalance: { decrement: amount }, version: { increment: 1 } },
  });
  if (res.count !== 1) {
    // Should never happen — means the books are out of balance. Roll back loudly.
    throw new EscrowError('VAULT_INSUFFICIENT', 500, 'Escrow vault balance mismatch; operation aborted');
  }
  return vault;
}

async function creditAvailable(tx: Tx, userId: string, amount: number) {
  const wallet = await ensureWallet(tx, userId);
  await tx.wallet.update({
    where: { id: wallet.id },
    data: { availableBalance: { increment: amount }, version: { increment: 1 } },
  });
  return wallet;
}

// ---------------------------------------------------------------------------
// LOCK: buyer wallet -> vault safe-hold
// ---------------------------------------------------------------------------

export async function lockFundsTx(tx: Tx, tradeId: string, buyerId: string, paymentMethod = 'WALLET') {
  const trade = await loadTrade(tx, tradeId);
  if (trade.buyerId !== buyerId) throw new EscrowError('FORBIDDEN', 403, 'Only the buyer can deposit funds');
  const price = trade.agreedPrice;
  if (!(price > 0)) throw new EscrowError('INVALID_PRICE', 400, 'Trade has no valid agreed price');

  // Status + price guard: a concurrent deposit or price change makes this match 0 rows.
  const moved = await tx.tradeSession.updateMany({
    where: { id: tradeId, buyerId, status: 'NEGOTIATING', agreedPrice: price },
    data: { status: 'MONEY_IN_SAFE_HOLD', depositedAt: new Date(), paymentMethod },
  });
  if (moved.count !== 1) {
    throw new EscrowError('INVALID_STATE', 409, 'Trade is no longer awaiting deposit (or its price changed). Refresh and try again.');
  }

  const reserved = await tx.product.updateMany({
    where: { id: trade.productId, status: 'AVAILABLE' },
    data: { status: 'RESERVED_IN_TRADE' },
  });
  if (reserved.count !== 1) {
    throw new EscrowError('PRODUCT_UNAVAILABLE', 409, 'This product is no longer available');
  }

  const buyerWallet = await ensureWallet(tx, buyerId);
  const debited = await tx.wallet.updateMany({
    where: { id: buyerWallet.id, availableBalance: { gte: price } },
    data: { availableBalance: { decrement: price }, version: { increment: 1 } },
  });
  if (debited.count !== 1) {
    throw new EscrowError('INSUFFICIENT_FUNDS', 400, 'Insufficient wallet balance');
  }

  const vault = await ensureVault(tx);
  await tx.wallet.update({
    where: { id: vault.id },
    data: { safeHoldBalance: { increment: price }, version: { increment: 1 } },
  });

  await tx.ledgerEntry.create({
    data: {
      tradeSessionId: tradeId,
      sourceWalletId: buyerWallet.id,
      destWalletId: vault.id,
      amount: price,
      currency: trade.currency,
      txType: 'ESCROW_LOCK',
      paymentProvider: paymentMethod,
      idempotencyKey: `escrow_lock_${tradeId}`,
      notes: `Buyer locked ${price} UZS in escrow for "${trade.product.title}"`,
    },
  });

  return { trade, amount: price };
}

export function lockFunds(tradeId: string, buyerId: string, paymentMethod = 'WALLET') {
  return prisma.$transaction((tx) => lockFundsTx(tx, tradeId, buyerId, paymentMethod), TX_OPTIONS);
}

// ---------------------------------------------------------------------------
// RELEASE: vault safe-hold -> seller wallet (trade COMPLETED)
// ---------------------------------------------------------------------------

export interface ReleaseOptions {
  requireBuyerId?: string;
  extraWhere?: Prisma.TradeSessionWhereInput;
  reason?: string;
}

export async function releaseToSellerTx(tx: Tx, tradeId: string, fromStatuses: string[], opts: ReleaseOptions = {}) {
  const trade = await loadTrade(tx, tradeId);
  if (opts.requireBuyerId && trade.buyerId !== opts.requireBuyerId) {
    throw new EscrowError('FORBIDDEN', 403, 'Only the buyer can confirm receipt');
  }
  if (!trade.depositedAt) throw new EscrowError('NO_FUNDS', 400, 'No funds were deposited for this trade');
  const price = trade.agreedPrice;

  const moved = await tx.tradeSession.updateMany({
    where: { ...(opts.extraWhere ?? {}), id: tradeId, status: { in: fromStatuses }, withdrawnAt: null },
    data: { status: 'COMPLETED', completedAt: new Date() },
  });
  if (moved.count !== 1) {
    throw new EscrowError('INVALID_STATE', 409, 'Trade can no longer be released. Refresh and try again.');
  }

  const vault = await debitVault(tx, price);
  const sellerWallet = await creditAvailable(tx, trade.sellerId, price);

  await tx.product.update({ where: { id: trade.productId }, data: { status: 'SOLD' } });
  const closedNegotiations = await closeOtherNegotiationsTx(tx, trade.productId, tradeId);
  await tx.user.update({ where: { id: trade.sellerId }, data: { successfulSalesCount: { increment: 1 } } });
  await tx.user.update({ where: { id: trade.buyerId }, data: { successfulBuysCount: { increment: 1 } } });

  await tx.ledgerEntry.create({
    data: {
      tradeSessionId: tradeId,
      sourceWalletId: vault.id,
      destWalletId: sellerWallet.id,
      amount: price,
      currency: trade.currency,
      txType: 'ESCROW_RELEASE_PAYOUT',
      idempotencyKey: `escrow_release_${tradeId}`,
      notes: opts.reason ?? `Escrow released ${price} UZS to seller`,
    },
  });

  return { trade, amount: price, closedNegotiations };
}

export function releaseToSeller(tradeId: string, fromStatuses: string[], opts: ReleaseOptions = {}) {
  return prisma.$transaction((tx) => releaseToSellerTx(tx, tradeId, fromStatuses, opts), TX_OPTIONS);
}

// ---------------------------------------------------------------------------
// SOLD: close other buyers' open negotiations on the same product
// ---------------------------------------------------------------------------

export interface ClosedNegotiations {
  productTitle: string;
  trades: { id: string; buyerId: string }[];
}

/**
 * Once a product is SOLD, every other trade still NEGOTIATING on it is dead.
 * No money is held in a NEGOTIATING trade, so this is a status change only.
 * Call inside the same transaction that marks the product SOLD, then pass the
 * result to announceClosedNegotiations after commit.
 */
export async function closeOtherNegotiationsTx(tx: Tx, productId: string, soldTradeId: string): Promise<ClosedNegotiations> {
  const open = await tx.tradeSession.findMany({
    where: { productId, status: 'NEGOTIATING', id: { not: soldTradeId } },
    select: { id: true, buyerId: true, product: { select: { title: true } } },
  });
  const trades: { id: string; buyerId: string }[] = [];
  for (const t of open) {
    // Conditional per-trade update: skip any that changed state concurrently.
    const moved = await tx.tradeSession.updateMany({
      where: { id: t.id, status: 'NEGOTIATING' },
      data: { status: 'CANCELLED_WITHDRAWN', withdrawnAt: new Date() },
    });
    if (moved.count === 1) trades.push({ id: t.id, buyerId: t.buyerId });
  }
  return { productTitle: open[0]?.product.title ?? '', trades };
}

/** Post-commit: tell each buyer whose negotiation was closed that the item sold. Never throws. */
export async function announceClosedNegotiations(closed: ClosedNegotiations | undefined) {
  for (const t of closed?.trades ?? []) {
    await announceTradeEvent({
      tradeId: t.id,
      actorId: CENTRAL_VAULT_ID,
      newStatus: 'CANCELLED_WITHDRAWN',
      chat: {
        text: '❌ Bu mahsulot boshqa xaridorga sotildi. Savdo suhbati avtomatik yopildi.',
        eventType: 'MONEY_WITHDRAWN',
      },
      notify: {
        userIds: [t.buyerId],
        title: 'Item sold to another buyer',
        message: `"${closed!.productTitle}" was sold to another buyer, so your negotiation was closed.`,
        type: 'TRADE_WITHDRAWN',
      },
    });
  }
}

// ---------------------------------------------------------------------------
// REFUND: vault safe-hold -> buyer wallet (trade CANCELLED_WITHDRAWN)
// ---------------------------------------------------------------------------

export interface RefundOptions {
  requireBuyerId?: string;
  requireNotShipped?: boolean;
  reason?: string;
}

export async function refundToBuyerTx(tx: Tx, tradeId: string, fromStatuses: string[], opts: RefundOptions = {}) {
  const trade = await loadTrade(tx, tradeId);
  if (opts.requireBuyerId && trade.buyerId !== opts.requireBuyerId) {
    throw new EscrowError('FORBIDDEN', 403, 'Only the buyer can withdraw funds');
  }
  if (!trade.depositedAt) throw new EscrowError('NO_FUNDS', 400, 'No funds were deposited for this trade');
  if (opts.requireNotShipped && trade.shippedAt) {
    throw new EscrowError(
      'ALREADY_SHIPPED',
      400,
      'The seller has already marked this product as dispatched. Inspect it and confirm receipt, or file a report.'
    );
  }
  const price = trade.agreedPrice;

  const moved = await tx.tradeSession.updateMany({
    where: {
      id: tradeId,
      status: { in: fromStatuses },
      withdrawnAt: null,
      ...(opts.requireNotShipped ? { shippedAt: null } : {}),
    },
    data: { status: 'CANCELLED_WITHDRAWN', withdrawnAt: new Date() },
  });
  if (moved.count !== 1) {
    throw new EscrowError('INVALID_STATE', 409, 'Trade can no longer be refunded. Refresh and try again.');
  }

  const vault = await debitVault(tx, price);
  const buyerWallet = await creditAvailable(tx, trade.buyerId, price);

  await tx.product.updateMany({
    where: { id: trade.productId, status: 'RESERVED_IN_TRADE' },
    data: { status: 'AVAILABLE' },
  });

  await tx.ledgerEntry.create({
    data: {
      tradeSessionId: tradeId,
      sourceWalletId: vault.id,
      destWalletId: buyerWallet.id,
      amount: price,
      currency: trade.currency,
      txType: 'ESCROW_REFUND_WITHDRAWAL',
      idempotencyKey: `escrow_refund_${tradeId}`,
      notes: opts.reason ?? `Escrow refunded ${price} UZS to buyer`,
    },
  });

  return { trade, amount: price };
}

export function refundToBuyer(tradeId: string, fromStatuses: string[], opts: RefundOptions = {}) {
  return prisma.$transaction((tx) => refundToBuyerTx(tx, tradeId, fromStatuses, opts), TX_OPTIONS);
}

// ---------------------------------------------------------------------------
// Post-commit side effects (chat notice, notification, socket). Never throws.
// ---------------------------------------------------------------------------

export interface TradeAnnouncement {
  tradeId: string;
  /** Sender of the system chat message (the acting user, or CENTRAL_VAULT_ID for automated actions). */
  actorId: string;
  newStatus?: string;
  chat?: { text: string; eventType: string };
  notify?: { userIds: string[]; title: string; message: string; type: string };
  extra?: Record<string, unknown>;
}

export async function announceTradeEvent(a: TradeAnnouncement) {
  try {
    if (a.chat) {
      await prisma.chatMessage.create({
        data: {
          tradeSessionId: a.tradeId,
          senderId: a.actorId,
          messageText: a.chat.text,
          isSystemEvent: true,
          systemEventType: a.chat.eventType,
        },
      });
    }
    if (a.notify) {
      for (const userId of a.notify.userIds) {
        await prisma.notification.create({
          data: {
            userId,
            title: a.notify.title,
            message: a.notify.message,
            type: a.notify.type,
            linkId: a.tradeId,
          },
        });
      }
    }
  } catch (err) {
    console.warn(`Non-blocking trade announcement error (trade ${a.tradeId}):`, err);
  }

  try {
    if (io) {
      const payload = { tradeId: a.tradeId, ...(a.newStatus ? { newStatus: a.newStatus } : {}), ...(a.extra ?? {}) };
      io.to(`trade_${a.tradeId}`).emit('trade_status_updated', payload);
      io.to(`trade_${a.tradeId}`).emit('trade_status_changed', payload);
      for (const userId of a.notify?.userIds ?? []) {
        io.to(`user_${userId}`).emit('notification', { tradeId: a.tradeId });
      }
    }
  } catch (err) {
    console.warn(`Non-blocking socket emit error (trade ${a.tradeId}):`, err);
  }

  if (a.notify) {
    // Phone push for users who aren't looking at the app. sendPush never throws.
    void sendPush(a.notify.userIds, {
      title: a.notify.title,
      body: a.notify.message,
      data: { tradeId: a.tradeId, type: a.notify.type },
    });
  }
}

/** Standard announcement after a successful lockFunds (used by every deposit path). */
export function announceDeposit(trade: TradeWithProduct, amount: number) {
  return announceTradeEvent({
    tradeId: trade.id,
    actorId: trade.buyerId,
    newStatus: 'MONEY_IN_SAFE_HOLD',
    chat: {
      text: `🛡️ OFFICIAL SYSTEM NOTICE: Customer deposited ${formatUzs(amount)} into the Central Bank Account. The funds are safely secured. Seller is now cleared to deliver the item.`,
      eventType: 'MONEY_DEPOSITED',
    },
    notify: {
      userIds: [trade.sellerId],
      title: '🛡️ Safe-Hold Deposit Received!',
      message: `Customer deposited ${formatUzs(amount)} into Central Account for "${trade.product.title}". Safe to deliver now!`,
      type: 'TRADE_DEPOSIT',
    },
  });
}

export function formatUzs(amount: number) {
  return `${amount.toLocaleString('en-US').replace(/,/g, ' ')} so'm`;
}
