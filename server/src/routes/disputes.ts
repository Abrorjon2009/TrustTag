import { Router } from 'express';
import { prisma } from '../db';
import { requireAuth, AuthRequest } from '../middleware/auth';
import { parsePaging } from '../utils/pagination';
import {
  Tx,
  TX_OPTIONS,
  EscrowError,
  sendEscrowError,
  ensureWallet,
  releaseToSellerTx,
  closeOtherNegotiationsTx,
  announceClosedNegotiations,
  ClosedNegotiations,
  refundToBuyerTx,
  announceTradeEvent,
} from '../services/escrowService';

const router = Router();

const ACTIVE_DISPUTE_STATUSES = ['OPEN_PENDING', 'INVESTIGATING'];
const RESOLVE_ACTIONS = ['PAY_SELLER', 'REFUND_BUYER', 'BAN_ACCUSED', 'DISMISS'] as const;
type ResolveAction = (typeof RESOLVE_ACTIONS)[number];

const MAX_EVIDENCE = 10;

function isNonEmptyString(v: unknown, maxLen: number): v is string {
  return typeof v === 'string' && v.trim().length > 0 && v.length <= maxLen;
}

// POST /api/disputes - File a report
router.post('/', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { tradeSessionId, reasonCode, description, evidenceUrls } = req.body ?? {};
    const reporterId = req.userId!;

    if (
      !isNonEmptyString(tradeSessionId, 64) ||
      !isNonEmptyString(reasonCode, 64) ||
      !isNonEmptyString(description, 2000)
    ) {
      return res.status(400).json({ error: 'Missing or invalid dispute fields', code: 'INVALID_INPUT' });
    }
    if (
      evidenceUrls !== undefined &&
      (!Array.isArray(evidenceUrls) ||
        evidenceUrls.length > MAX_EVIDENCE ||
        !evidenceUrls.every((u) => isNonEmptyString(u, 2048)))
    ) {
      return res.status(400).json({
        error: `evidenceUrls must be an array of at most ${MAX_EVIDENCE} URLs`,
        code: 'INVALID_INPUT',
      });
    }
    const evidence: string[] = evidenceUrls ?? [];

    const trade = await prisma.tradeSession.findUnique({ where: { id: tradeSessionId } });
    if (!trade) return res.status(404).json({ error: 'Trade session not found', code: 'TRADE_NOT_FOUND' });
    if (trade.buyerId !== reporterId && trade.sellerId !== reporterId) {
      return res.status(403).json({ error: 'Only trade participants can file a report', code: 'FORBIDDEN' });
    }
    const accusedId = trade.buyerId === reporterId ? trade.sellerId : trade.buyerId;

    const activeDispute = await prisma.dispute.findFirst({
      where: { tradeSessionId, status: { in: ACTIVE_DISPUTE_STATUSES } },
      select: { id: true },
    });
    if (activeDispute) {
      return res.status(409).json({ error: 'This trade already has an open report', code: 'DISPUTE_EXISTS' });
    }

    // Post-withdrawal path: the seller reports a buyer who pulled the money back.
    let withdrawnPath = false;
    if (trade.status === 'CANCELLED_WITHDRAWN') {
      const priorDispute = await prisma.dispute.findFirst({ where: { tradeSessionId }, select: { id: true } });
      if (reporterId !== trade.sellerId || !trade.depositedAt || priorDispute) {
        return res.status(409).json({ error: 'This trade can no longer be reported', code: 'INVALID_STATE' });
      }
      withdrawnPath = true;
    } else if (trade.status !== 'NEGOTIATING' && trade.status !== 'MONEY_IN_SAFE_HOLD') {
      return res.status(409).json({ error: 'This trade can no longer be reported', code: 'INVALID_STATE' });
    }

    const dispute = await prisma.$transaction(async (tx) => {
      // Status guard inside the transaction: a concurrent release/refund/report makes this match 0 rows.
      const moved = await tx.tradeSession.updateMany({
        where: { id: tradeSessionId, status: trade.status },
        data: { status: 'UNDER_INVESTIGATION', disputedAt: new Date() },
      });
      if (moved.count !== 1) {
        throw new EscrowError('INVALID_STATE', 409, 'Trade status changed. Refresh and try again.');
      }

      const created = await tx.dispute.create({
        data: {
          tradeSessionId,
          reporterId,
          accusedId,
          reasonCode,
          description,
          status: 'OPEN_PENDING',
          evidence: {
            create: evidence.map((url) => ({ uploaderId: reporterId, fileUrl: url, fileType: 'IMAGE' })),
          },
        },
        include: { evidence: true },
      });

      await tx.user.update({
        where: { id: accusedId },
        data: { unresolvedReportsCount: { increment: 1 } },
      });

      if (withdrawnPath) {
        // Freeze what the buyer still has (up to the trade price) until an admin decides.
        const buyerWallet = await ensureWallet(tx, trade.buyerId);
        const freezeAmt = Math.min(buyerWallet.availableBalance, trade.agreedPrice);
        if (freezeAmt > 0) {
          const frozen = await tx.wallet.updateMany({
            where: { id: buyerWallet.id, availableBalance: { gte: freezeAmt } },
            data: {
              availableBalance: { decrement: freezeAmt },
              frozenBalance: { increment: freezeAmt },
              version: { increment: 1 },
            },
          });
          if (frozen.count !== 1) {
            throw new EscrowError('CONCURRENT_UPDATE', 409, 'Wallet changed during the report. Please try again.');
          }
          await tx.ledgerEntry.create({
            data: {
              tradeSessionId,
              sourceWalletId: buyerWallet.id,
              destWalletId: buyerWallet.id,
              amount: freezeAmt,
              currency: trade.currency,
              txType: 'DISPUTE_FREEZE',
              idempotencyKey: `dispute_freeze_${created.id}`,
              notes: `Frozen pending dispute ${created.id} (post-withdrawal report by seller)`,
            },
          });
        }
      }

      return created;
    }, TX_OPTIONS);

    await announceTradeEvent({
      tradeId: tradeSessionId,
      actorId: reporterId,
      newStatus: 'UNDER_INVESTIGATION',
      chat: {
        text: `🚨 OFFICIAL SYSTEM NOTICE: A Report has been filed for "${reasonCode}". All funds are frozen and the trade is locked under Admin investigation. Chat history and account modifications are permanently preserved.`,
        eventType: 'REPORT_FILED',
      },
      notify: {
        userIds: [accusedId],
        title: '🚨 A report was filed against you',
        message: `A report ("${reasonCode}") was filed on one of your trades. The trade is locked until an admin reviews it.`,
        type: 'REPORT_FILED',
      },
    });

    res.status(201).json(dispute);
  } catch (error) {
    if (sendEscrowError(res, error)) return;
    console.error('Report error:', error);
    res.status(500).json({ error: 'Failed to file dispute report' });
  }
});

// GET /api/disputes - Admin list of all disputes
router.get('/', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.user?.isAdmin) {
      return res.status(403).json({ error: 'Admin access required' });
    }
    const disputes = await prisma.dispute.findMany({
      include: {
        tradeSession: {
          include: {
            product: true,
            buyer: { select: { id: true, fullName: true, phoneNumber: true, email: true } },
            seller: { select: { id: true, fullName: true, phoneNumber: true, email: true } },
          },
        },
        reporter: { select: { id: true, fullName: true, phoneNumber: true, email: true } },
        accused: { select: { id: true, fullName: true, phoneNumber: true, email: true } },
        evidence: true,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...parsePaging(req.query, 100, 200),
    });

    res.json(disputes);
  } catch (error) {
    console.error('Fetch disputes error:', error);
    res.status(500).json({ error: 'Failed to fetch disputes' });
  }
});

const FINAL_DISPUTE_STATUS: Record<Exclude<ResolveAction, 'BAN_ACCUSED'>, string> = {
  PAY_SELLER: 'RESOLVED_SELLER_PAID',
  REFUND_BUYER: 'RESOLVED_BUYER_REFUNDED',
  DISMISS: 'DISMISSED',
};

/** Minimum time the buyer gets to confirm/report again after a dispute is dismissed. */
const DISMISS_GRACE_MS = 24 * 60 * 60 * 1000;

/** Move the trade out of UNDER_INVESTIGATION, refusing if someone else already did. */
async function moveTradeFromInvestigation(tx: Tx, tradeId: string, data: Record<string, unknown>) {
  const moved = await tx.tradeSession.updateMany({
    where: { id: tradeId, status: 'UNDER_INVESTIGATION' },
    data,
  });
  if (moved.count !== 1) {
    throw new EscrowError('INVALID_STATE', 409, 'Trade is no longer under investigation. Refresh and try again.');
  }
}

// POST /api/disputes/:id/resolve - Admin dispute adjudication
router.post('/:id/resolve', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.user?.isAdmin) {
      return res.status(403).json({ error: 'Admin access required' });
    }
    const { action, adminNotes } = req.body ?? {};
    if (!RESOLVE_ACTIONS.includes(action)) {
      return res.status(400).json({ error: 'Unsupported resolution action', code: 'INVALID_ACTION' });
    }
    if (adminNotes !== undefined && adminNotes !== null && !(typeof adminNotes === 'string' && adminNotes.length <= 2000)) {
      return res.status(400).json({ error: 'adminNotes must be a string', code: 'INVALID_INPUT' });
    }
    const notes: string | undefined = adminNotes || undefined;
    const resolvedBy = req.user.fullName || 'Platform Admin';
    const act = action as ResolveAction;

    const dispute = await prisma.dispute.findUnique({
      where: { id: req.params.id },
      include: { tradeSession: true },
    });
    if (!dispute) return res.status(404).json({ error: 'Dispute not found', code: 'DISPUTE_NOT_FOUND' });
    const trade = dispute.tradeSession;

    // Set inside the transaction when this resolution sells the product; announced after commit.
    let closedNegotiations: ClosedNegotiations | undefined;
    const newTradeStatus = await prisma.$transaction(async (tx): Promise<string> => {
      // Dispute guard: only an open dispute can be acted on (blocks double resolution).
      const claimed = await tx.dispute.updateMany({
        where: { id: dispute.id, status: { in: ACTIVE_DISPUTE_STATUSES } },
        data:
          act === 'BAN_ACCUSED'
            ? { status: 'INVESTIGATING', adminNotes: `${notes ?? ''} [Accused account banned]`.trim() }
            : { status: FINAL_DISPUTE_STATUS[act], adminNotes: notes, resolvedBy, resolvedAt: new Date() },
      });
      if (claimed.count !== 1) {
        throw new EscrowError('DISPUTE_CLOSED', 409, 'This dispute has already been resolved');
      }

      if (act === 'BAN_ACCUSED') {
        await tx.user.update({ where: { id: dispute.accusedId }, data: { isBanned: true } });
        return 'UNDER_INVESTIGATION';
      }

      const reason = `Admin adjudication (${act}) of dispute ${dispute.id}${notes ? `: ${notes}` : ''}`;
      let status: string;

      if (!trade.depositedAt) {
        // No money ever entered escrow.
        if (act !== 'DISMISS') {
          throw new EscrowError('NO_FUNDS', 400, 'No funds were deposited for this trade');
        }
        await moveTradeFromInvestigation(tx, trade.id, { status: 'NEGOTIATING' });
        status = 'NEGOTIATING';
      } else if (!trade.withdrawnAt) {
        // Funds are still in the vault's safe-hold.
        if (act === 'PAY_SELLER') {
          ({ closedNegotiations } = await releaseToSellerTx(tx, trade.id, ['UNDER_INVESTIGATION'], { reason }));
          status = 'COMPLETED';
        } else if (act === 'REFUND_BUYER') {
          await refundToBuyerTx(tx, trade.id, ['UNDER_INVESTIGATION'], { reason });
          status = 'CANCELLED_WITHDRAWN';
        } else {
          // Give the buyer a fresh window after a dismissed dispute: if the original
          // auto-release time already passed during the investigation, the cron would
          // otherwise pay the seller within minutes.
          const data: Record<string, unknown> = { status: 'MONEY_IN_SAFE_HOLD' };
          if (trade.autoReleaseAt) {
            const minRelease = new Date(Date.now() + DISMISS_GRACE_MS);
            data.autoReleaseAt = trade.autoReleaseAt > minRelease ? trade.autoReleaseAt : minRelease;
          }
          await moveTradeFromInvestigation(tx, trade.id, data);
          status = 'MONEY_IN_SAFE_HOLD';
        }
      } else {
        // Post-withdrawal report: money sits in the buyer's frozenBalance.
        const freeze = await tx.ledgerEntry.findUnique({
          where: { idempotencyKey: `dispute_freeze_${dispute.id}` },
        });
        const frozenAmt = freeze?.amount ?? 0;
        const buyerWallet = await ensureWallet(tx, trade.buyerId);

        if (frozenAmt > 0) {
          const debited = await tx.wallet.updateMany({
            where: { id: buyerWallet.id, frozenBalance: { gte: frozenAmt } },
            data:
              act === 'PAY_SELLER'
                ? { frozenBalance: { decrement: frozenAmt }, version: { increment: 1 } }
                : {
                    frozenBalance: { decrement: frozenAmt },
                    availableBalance: { increment: frozenAmt },
                    version: { increment: 1 },
                  },
          });
          if (debited.count !== 1) {
            throw new EscrowError('FROZEN_MISMATCH', 500, 'Frozen balance mismatch; operation aborted');
          }
        }

        if (act === 'PAY_SELLER') {
          await moveTradeFromInvestigation(tx, trade.id, { status: 'COMPLETED', completedAt: new Date() });
          if (frozenAmt > 0) {
            const sellerWallet = await ensureWallet(tx, trade.sellerId);
            await tx.wallet.update({
              where: { id: sellerWallet.id },
              data: { availableBalance: { increment: frozenAmt }, version: { increment: 1 } },
            });
            await tx.ledgerEntry.create({
              data: {
                tradeSessionId: trade.id,
                sourceWalletId: buyerWallet.id,
                destWalletId: sellerWallet.id,
                amount: frozenAmt,
                currency: trade.currency,
                txType: 'DISPUTE_PAYOUT',
                idempotencyKey: `dispute_payout_${dispute.id}`,
                notes: reason,
              },
            });
          }
          // The product went back on sale at withdrawal; only mark it sold if nobody else has it.
          const sold = await tx.product.updateMany({
            where: { id: trade.productId, status: 'AVAILABLE' },
            data: { status: 'SOLD' },
          });
          if (sold.count === 1) {
            closedNegotiations = await closeOtherNegotiationsTx(tx, trade.productId, trade.id);
          }
          await tx.user.update({ where: { id: trade.sellerId }, data: { successfulSalesCount: { increment: 1 } } });
          await tx.user.update({ where: { id: trade.buyerId }, data: { successfulBuysCount: { increment: 1 } } });
          status = 'COMPLETED';
        } else {
          await moveTradeFromInvestigation(tx, trade.id, { status: 'CANCELLED_WITHDRAWN' });
          if (frozenAmt > 0) {
            await tx.ledgerEntry.create({
              data: {
                tradeSessionId: trade.id,
                sourceWalletId: buyerWallet.id,
                destWalletId: buyerWallet.id,
                amount: frozenAmt,
                currency: trade.currency,
                txType: 'DISPUTE_UNFREEZE',
                idempotencyKey: `dispute_unfreeze_${dispute.id}`,
                notes: reason,
              },
            });
          }
          status = 'CANCELLED_WITHDRAWN';
        }
      }

      await tx.user.updateMany({
        where: { id: dispute.accusedId, unresolvedReportsCount: { gt: 0 } },
        data: { unresolvedReportsCount: { decrement: 1 } },
      });

      return status;
    }, TX_OPTIONS);

    await announceTradeEvent({
      tradeId: trade.id,
      actorId: req.userId!,
      newStatus: newTradeStatus,
      chat: {
        text: `⚖️ ADMIN QARORI (${act.replace(/_/g, ' ')}): ${notes || 'Tekshiruv yakunlandi.'}`,
        eventType: 'REPORT_FILED',
      },
      notify: {
        userIds: [trade.buyerId, trade.sellerId],
        title: '⚖️ Admin decision on your trade',
        message: `An admin acted on the report for your trade: ${act.replace(/_/g, ' ')}.`,
        type: 'REPORT_FILED',
      },
    });
    await announceClosedNegotiations(closedNegotiations);

    res.json({ success: true, message: `Dispute resolved with action: ${act}` });
  } catch (error) {
    if (sendEscrowError(res, error)) return;
    console.error('Resolve dispute error:', error);
    res.status(500).json({ error: 'Failed to resolve dispute' });
  }
});

export default router;
