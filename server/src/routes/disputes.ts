import { Router } from 'express';
import { prisma } from '../db';
import { io } from '../index';
import { requireAuth, AuthRequest } from '../middleware/auth';

const router = Router();
const CENTRAL_VAULT_ID = '00000000-0000-0000-0000-000000000000';

// POST /api/disputes - File a report
router.post('/', requireAuth, async (req: AuthRequest, res) => {
  try {
    const {
      tradeSessionId,
      reasonCode,
      description,
      evidenceUrls, // array of string URLs
    } = req.body;
    const reporterId = req.userId!;

    if (!tradeSessionId || !reasonCode || !description) {
      return res.status(400).json({ error: 'Missing required dispute fields' });
    }

    const trade = await prisma.tradeSession.findUnique({
      where: { id: tradeSessionId },
      include: { buyer: true, seller: true },
    });

    if (!trade) return res.status(404).json({ error: 'Trade session not found' });
    if (trade.buyerId !== reporterId && trade.sellerId !== reporterId) {
      return res.status(403).json({ error: 'Only trade participants can file a report' });
    }

    const accusedId = trade.buyerId === reporterId ? trade.sellerId : trade.buyerId;

    let dispute: any;

    await prisma.$transaction(async (tx) => {
      // 1. Create dispute record
      dispute = await tx.dispute.create({
        data: {
          tradeSessionId,
          reporterId,
          accusedId,
          reasonCode,
          description,
          status: 'OPEN_PENDING',
          evidence: {
            create: Array.isArray(evidenceUrls)
              ? evidenceUrls.map((url: string) => ({
                  uploaderId: reporterId,
                  fileUrl: url,
                  fileType: 'IMAGE',
                }))
              : [],
          },
        },
        include: { evidence: true },
      });

      // 2. Put Trade under investigation
      await tx.tradeSession.update({
        where: { id: tradeSessionId },
        data: {
          status: 'UNDER_INVESTIGATION',
          disputedAt: new Date(),
        },
      });

      // 3. Increment unresolved reports count on accused user
      await tx.user.update({
        where: { id: accusedId },
        data: { unresolvedReportsCount: { increment: 1 } },
      });

      // 4. Freeze safety logic:
      // If customer withdrew money and seller filed report, freeze that amount in accused's wallet
      if (trade.status === 'CANCELLED_WITHDRAWN' && reporterId === trade.sellerId) {
        const buyerWallet = await tx.wallet.findUnique({ where: { userId: trade.buyerId } });
        if (buyerWallet && buyerWallet.availableBalance > 0) {
          const freezeAmt = Math.min(buyerWallet.availableBalance, trade.agreedPrice);
          await tx.wallet.update({
            where: { id: buyerWallet.id },
            data: {
              availableBalance: { decrement: freezeAmt },
              frozenBalance: { increment: freezeAmt },
            },
          });
        }
      }

      // 5. Inject verified System Notice in chat
      await tx.chatMessage.create({
        data: {
          tradeSessionId,
          senderId: reporterId,
          messageText: `🚨 OFFICIAL SYSTEM NOTICE: A Report has been filed for "${reasonCode}". All funds are frozen and the trade is locked under Admin investigation. Chat history and account modifications are permanently preserved.`,
          isSystemEvent: true,
          systemEventType: 'REPORT_FILED',
        },
      });
    });

    if (io) {
      io.to(`trade_${tradeSessionId}`).emit('trade_status_updated', {
        tradeId: tradeSessionId,
        newStatus: 'UNDER_INVESTIGATION',
      });
    }

    res.status(201).json(dispute);
  } catch (error) {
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
      orderBy: { createdAt: 'desc' },
    });

    res.json(disputes);
  } catch (error) {
    console.error('Fetch disputes error:', error);
    res.status(500).json({ error: 'Failed to fetch disputes' });
  }
});

// POST /api/disputes/:id/resolve - Admin dispute adjudication
router.post('/:id/resolve', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.user?.isAdmin) {
      return res.status(403).json({ error: 'Admin access required' });
    }
    const { action, adminNotes, resolvedBy } = req.body;
    // action: 'PAY_SELLER' | 'REFUND_BUYER' | 'BAN_ACCUSED' | 'DISMISS'

    const dispute = await prisma.dispute.findUnique({
      where: { id: req.params.id },
      include: {
        tradeSession: { include: { product: true } },
        accused: { select: { id: true, unresolvedReportsCount: true } },
      },
    });

    if (!dispute) return res.status(404).json({ error: 'Dispute not found' });
    const trade = dispute.tradeSession;
    const price = trade.agreedPrice;
    const resolverName = resolvedBy || req.user?.fullName || 'Platform Admin';

    await prisma.$transaction(async (tx) => {
      if (action === 'PAY_SELLER') {
        const vaultWallet = await tx.wallet.findUnique({ where: { userId: CENTRAL_VAULT_ID } });
        if (vaultWallet && vaultWallet.safeHoldBalance >= price) {
          await tx.wallet.update({
            where: { id: vaultWallet.id },
            data: { safeHoldBalance: { decrement: price } },
          });
        }

        // Also unfreeze buyer's frozenBalance if any was frozen during post-withdrawal dispute
        const buyerWallet = await tx.wallet.findUnique({ where: { userId: trade.buyerId } });
        if (buyerWallet && buyerWallet.frozenBalance > 0) {
          const unfreezeAmt = Math.min(buyerWallet.frozenBalance, price);
          await tx.wallet.update({
            where: { id: buyerWallet.id },
            data: { frozenBalance: { decrement: unfreezeAmt } },
          });
        }

        let sellerWallet = await tx.wallet.findUnique({ where: { userId: trade.sellerId } });
        if (!sellerWallet) {
          sellerWallet = await tx.wallet.create({
            data: { userId: trade.sellerId, availableBalance: price },
          });
        } else {
          sellerWallet = await tx.wallet.update({
            where: { id: sellerWallet.id },
            data: { availableBalance: { increment: price } },
          });
        }

        await tx.tradeSession.update({
          where: { id: trade.id },
          data: { status: 'COMPLETED', completedAt: new Date() },
        });

        await tx.product.update({
          where: { id: trade.productId },
          data: { status: 'SOLD' },
        });

        await tx.user.update({
          where: { id: trade.sellerId },
          data: { successfulSalesCount: { increment: 1 } },
        });
        await tx.user.update({
          where: { id: trade.buyerId },
          data: { successfulBuysCount: { increment: 1 } },
        });

        await tx.ledgerEntry.create({
          data: {
            tradeSessionId: trade.id,
            sourceWalletId: vaultWallet?.id,
            destWalletId: sellerWallet.id,
            amount: price,
            txType: 'ESCROW_RELEASE_PAYOUT',
            idempotencyKey: `DISPUTE_PAYOUT_${trade.id}_${Date.now()}`,
            notes: `Admin adjudication: payout approved for seller (${adminNotes || ''})`,
          },
        });

        await tx.dispute.update({
          where: { id: dispute.id },
          data: {
            status: 'RESOLVED_SELLER_PAID',
            adminNotes,
            resolvedBy: resolverName,
            resolvedAt: new Date(),
          },
        });
      } else if (action === 'REFUND_BUYER') {
        const vaultWallet = await tx.wallet.findUnique({ where: { userId: CENTRAL_VAULT_ID } });
        if (vaultWallet && vaultWallet.safeHoldBalance >= price) {
          await tx.wallet.update({
            where: { id: vaultWallet.id },
            data: { safeHoldBalance: { decrement: price } },
          });
        }

        let buyerWallet = await tx.wallet.findUnique({ where: { userId: trade.buyerId } });
        if (!buyerWallet) {
          buyerWallet = await tx.wallet.create({
            data: { userId: trade.buyerId, availableBalance: price },
          });
        } else {
          const unfreezeAmt = Math.min(buyerWallet.frozenBalance, price);
          buyerWallet = await tx.wallet.update({
            where: { id: buyerWallet.id },
            data: {
              availableBalance: { increment: price },
              ...(unfreezeAmt > 0 ? { frozenBalance: { decrement: unfreezeAmt } } : {}),
            },
          });
        }

        await tx.tradeSession.update({
          where: { id: trade.id },
          data: { status: 'CANCELLED_WITHDRAWN', withdrawnAt: new Date() },
        });

        await tx.product.update({
          where: { id: trade.productId },
          data: { status: 'AVAILABLE' },
        });

        await tx.ledgerEntry.create({
          data: {
            tradeSessionId: trade.id,
            sourceWalletId: vaultWallet?.id,
            destWalletId: buyerWallet.id,
            amount: price,
            txType: 'ESCROW_REFUND_WITHDRAWAL',
            idempotencyKey: `DISPUTE_REFUND_${trade.id}_${Date.now()}`,
            notes: `Admin adjudication: refund approved for buyer (${adminNotes || ''})`,
          },
        });

        await tx.dispute.update({
          where: { id: dispute.id },
          data: {
            status: 'RESOLVED_BUYER_REFUNDED',
            adminNotes,
            resolvedBy: resolverName,
            resolvedAt: new Date(),
          },
        });
      } else if (action === 'BAN_ACCUSED') {
        await tx.user.update({
          where: { id: dispute.accusedId },
          data: { isBanned: true },
        });
        await tx.dispute.update({
          where: { id: dispute.id },
          data: {
            status: dispute.status === 'OPEN_PENDING' ? 'INVESTIGATING' : dispute.status,
            adminNotes: `${adminNotes || ''} [Accused account banned]`.trim(),
            resolvedBy: resolverName,
            resolvedAt: new Date(),
          },
        });
      } else if (action === 'DISMISS') {
        const buyerWallet = await tx.wallet.findUnique({ where: { userId: trade.buyerId } });
        if (buyerWallet && buyerWallet.frozenBalance > 0) {
          const unfreezeAmt = Math.min(buyerWallet.frozenBalance, price);
          await tx.wallet.update({
            where: { id: buyerWallet.id },
            data: {
              frozenBalance: { decrement: unfreezeAmt },
              availableBalance: { increment: unfreezeAmt },
            },
          });
        }

        const restoredStatus = trade.depositedAt ? 'MONEY_IN_SAFE_HOLD' : 'NEGOTIATING';
        await tx.tradeSession.update({
          where: { id: trade.id },
          data: { status: restoredStatus },
        });

        await tx.dispute.update({
          where: { id: dispute.id },
          data: {
            status: 'DISMISSED',
            adminNotes,
            resolvedBy: resolverName,
            resolvedAt: new Date(),
          },
        });
      } else {
        throw new Error(`Unsupported resolution action: ${action}`);
      }

      if (action !== 'BAN_ACCUSED' && dispute.accused.unresolvedReportsCount > 0) {
        await tx.user.update({
          where: { id: dispute.accusedId },
          data: { unresolvedReportsCount: { decrement: 1 } },
        });
      }

      await tx.chatMessage.create({
        data: {
          tradeSessionId: trade.id,
          senderId: req.userId!,
          messageText: `⚖️ ADMIN QARORI (${action.replace(/_/g, ' ')}): ${adminNotes || 'Tekshiruv yakunlandi.'}`,
          isSystemEvent: true,
          systemEventType: 'REPORT_FILED',
        },
      });
    }, { maxWait: 15000, timeout: 25000 });

    if (io) {
      const nextStatus =
        action === 'PAY_SELLER'
          ? 'COMPLETED'
          : action === 'REFUND_BUYER'
          ? 'CANCELLED_WITHDRAWN'
          : action === 'DISMISS'
          ? (trade.depositedAt ? 'MONEY_IN_SAFE_HOLD' : 'NEGOTIATING')
          : trade.status;
      io.to(`trade_${trade.id}`).emit('trade_status_updated', {
        tradeId: trade.id,
        newStatus: nextStatus,
      });
      io.to(`trade_${trade.id}`).emit('trade_status_changed', {
        tradeId: trade.id,
        newStatus: nextStatus,
      });
    }

    res.json({ success: true, message: `Dispute resolved with action: ${action}` });
  } catch (error) {
    console.error('Resolve dispute error:', error);
    res.status(500).json({ error: 'Failed to resolve dispute' });
  }
});

export default router;

