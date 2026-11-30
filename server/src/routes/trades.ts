import { Router } from 'express';
import { prisma } from '../db';
import { io } from '../index';
import { lockFunds, releaseToSeller, refundToBuyer, announceTradeEvent, announceClosedNegotiations, announceDeposit, sendEscrowError, formatUzs } from '../services/escrowService';
import { requireAuth, AuthRequest } from '../middleware/auth';
import { parsePaging } from '../utils/pagination';
import { sendPush } from '../services/pushService';

// Chat history returned with a trade: the most recent N messages.
const CHAT_HISTORY_LIMIT = 200;

const router = Router();


// Helper to compute live status banner packet
export function getTradeBannerInfo(trade: any, currentUserId?: string) {
  switch (trade.status) {
    case 'NEGOTIATING':
      return {
        stage: 'STAGE_1_AGREEING',
        color: 'gray',
        badgeBg: '#F3F4F6',
        badgeText: '#4B5563',
        title: 'Agreeing on Terms',
        message: 'No money deposited yet. Do not hand over the product.',
        canDeposit: Boolean(currentUserId && trade.buyerId === currentUserId),
        canConfirmReceived: false,
        canWithdraw: false,
        canReport: true,
      };
    case 'MONEY_IN_SAFE_HOLD':
      const isShipped = Boolean(trade.shippedAt);
      return {
        stage: 'STAGE_2_SAFE_HOLD',
        color: 'green',
        badgeBg: '#DEF7EC',
        badgeText: '#03543F',
        title: isShipped ? 'Mahsulot Jo\'natildi • Mablag\' Xavfsiz Hisobda' : 'Pul Markaziy Xavfsiz Hisobda',
        message: isShipped
          ? `Sotuvchi mahsulotni jo'natdi/topshirdi. Tekshirib olgach, qabul qilishni tasdiqlang.`
          : `Xaridor ${trade.agreedPrice.toLocaleString()} so'm kiritdi. Mahsulotni topshirishingiz xavfsiz!`,
        canDeposit: false,
        canShip: Boolean(currentUserId && trade.sellerId === currentUserId && !isShipped),
        canConfirmReceived: Boolean(currentUserId && trade.buyerId === currentUserId),
        canWithdraw: Boolean(currentUserId && trade.buyerId === currentUserId && !isShipped),
        canReport: true,
      };
    case 'COMPLETED':
      return {
        stage: 'STAGE_3A_COMPLETED',
        color: 'blue',
        badgeBg: '#E1EFFE',
        badgeText: '#1E429F',
        title: 'Trade Completed',
        message: `Customer confirmed receipt. ${trade.agreedPrice.toLocaleString()} so'm has been sent to the Seller.`,
        canDeposit: false,
        canConfirmReceived: false,
        canWithdraw: false,
        canReport: false,
      };
    case 'CANCELLED_WITHDRAWN':
      return {
        stage: 'STAGE_3B_WITHDRAWN',
        color: 'yellow',
        badgeBg: '#FEF08A',
        badgeText: '#713F12',
        title: 'Money Withdrawn (Trade Cancelled)',
        message: 'Customer withdrew their money from the Central Account. DO NOT hand over the product!',
        canDeposit: false,
        canConfirmReceived: false,
        canWithdraw: false,
        // Only a seller whose buyer pulled deposited funds can dispute (e.g. product already handed over).
        canReport: Boolean(currentUserId && trade.sellerId === currentUserId && trade.depositedAt),
      };
    case 'UNDER_INVESTIGATION':
      return {
        stage: 'STAGE_4_INVESTIGATION',
        color: 'red',
        badgeBg: '#FDE8E8',
        badgeText: '#9B1C1C',
        title: 'Under Investigation',
        message: 'A report has been filed on this trade. Safe-Hold funds are frozen while Admins investigate.',
        canDeposit: false,
        canConfirmReceived: false,
        canWithdraw: false,
        canReport: false,
      };
    default:
      return {
        stage: 'UNKNOWN',
        color: 'gray',
        badgeBg: '#F3F4F6',
        badgeText: '#4B5563',
        title: 'Unknown Status',
        message: '',
        canDeposit: false,
        canConfirmReceived: false,
        canWithdraw: false,
        canReport: false,
      };
  }
}

// POST /api/trades/start - Initiate or resume a Safe Trade session
router.post('/start', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { productId, agreedPrice } = req.body;
    const buyerId = req.userId!;

    if (!productId || agreedPrice === undefined) {
      return res.status(400).json({ error: 'Missing required parameters' });
    }

    const numericPrice = parseFloat(agreedPrice);
    if (isNaN(numericPrice) || numericPrice <= 0) {
      return res.status(400).json({ error: 'Invalid agreed price' });
    }

    const product = await prisma.product.findUnique({
      where: { id: productId },
    });

    if (!product) {
      return res.status(404).json({ error: 'Product not found' });
    }

    if (product.status !== 'AVAILABLE') {
      return res.status(400).json({ error: 'This product is no longer available for new trades' });
    }

    if (product.sellerId === buyerId) {
      return res.status(400).json({ error: 'You cannot trade with your own product' });
    }

    // Check if an active trade session already exists between this buyer and product
    let trade = await prisma.tradeSession.findFirst({
      where: {
        productId,
        buyerId,
        status: { in: ['NEGOTIATING', 'MONEY_IN_SAFE_HOLD', 'UNDER_INVESTIGATION'] },
      },
    });

    if (!trade) {
      // Create new session
      trade = await prisma.tradeSession.create({
        data: {
          productId,
          buyerId,
          sellerId: product.sellerId,
          agreedPrice: numericPrice,
          status: 'NEGOTIATING',
        },
      });

      // System greeting message in chat
      await prisma.chatMessage.create({
        data: {
          tradeSessionId: trade.id,
          senderId: buyerId,
          messageText: `Started Safe Trade for "${product.title}" at agreed price of ${numericPrice.toLocaleString()} so'm.`,
          isSystemEvent: true,
          systemEventType: 'TERMS_AGREED',
        },
      });

      await prisma.notification.create({
        data: {
          userId: product.sellerId,
          title: '💬 Yangi Savdo Taklifi!',
          message: `"${product.title}" bo'yicha ${numericPrice.toLocaleString()} so'mga xavfsiz savdo suhbati boshlandi.`,
          type: 'NEW_MESSAGE',
          linkId: trade.id,
        },
      });
      io.to(`user_${product.sellerId}`).emit('notification', { tradeId: trade.id });
      void sendPush([product.sellerId], {
        title: '💬 Yangi Savdo Taklifi!',
        body: `"${product.title}" bo'yicha ${numericPrice.toLocaleString()} so'mga xavfsiz savdo suhbati boshlandi.`,
        data: { tradeId: trade.id, type: 'NEW_MESSAGE' },
      });
    }

    res.json(trade);
  } catch (error) {
    console.error('Error starting trade:', error);
    res.status(500).json({ error: 'Failed to start trade session' });
  }
});

// GET /api/trades/:id - Get trade session with banner state & chat history
router.get('/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const currentUserId = req.userId!;
    const trade = await prisma.tradeSession.findUnique({
      where: { id: req.params.id },
      include: {
        product: {
          include: {
            itemCity: true,
          },
        },
        buyer: {
          select: {
            id: true,
            fullName: true,
            avatarUrl: true,
            isPhoneVerified: true,
            phoneNumber: true,
          },
        },
        seller: {
          select: {
            id: true,
            fullName: true,
            avatarUrl: true,
            isPhoneVerified: true,
            phoneNumber: true,
            successfulSalesCount: true,
          },
        },
        review: true,
        chatMessages: {
          orderBy: { createdAt: 'desc' },
          take: CHAT_HISTORY_LIMIT,
          include: {
            sender: {
              select: {
                id: true,
                fullName: true,
                avatarUrl: true,
              },
            },
          },
        },
      },
    });

    if (!trade) {
      return res.status(404).json({ error: 'Trade session not found' });
    }

    if (trade.buyerId !== currentUserId && trade.sellerId !== currentUserId && !req.user?.isAdmin) {
      return res.status(403).json({ error: 'Unauthorized to access this trade' });
    }

    const banner = getTradeBannerInfo(trade, currentUserId);

    res.json({
      ...trade,
      chatMessages: [...trade.chatMessages].reverse(), // oldest → newest for the client
      product: {
        ...trade.product,
        images: JSON.parse(trade.product.images || '[]'),
      },
      banner,
    });
  } catch (error) {
    console.error('Error fetching trade:', error);
    res.status(500).json({ error: 'Failed to fetch trade session' });
  }
});

// GET /api/trades/user/:userId - List all trades for a user (as buyer or seller)
router.get('/user/:userId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { userId } = req.params;
    if (req.userId !== userId && !req.user?.isAdmin) {
      return res.status(403).json({ error: 'Unauthorized' });
    }
    const trades = await prisma.tradeSession.findMany({
      where: {
        OR: [{ buyerId: userId }, { sellerId: userId }],
      },
      include: {
        product: true,
        buyer: { select: { id: true, fullName: true, avatarUrl: true, phoneNumber: true } },
        seller: { select: { id: true, fullName: true, avatarUrl: true, phoneNumber: true } },
        chatMessages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      ...parsePaging(req.query, 100, 100),
    });

    const formatted = trades.map((t) => ({
      ...t,
      product: {
        ...t.product,
        images: JSON.parse(t.product.images || '[]'),
      },
      banner: getTradeBannerInfo(t, userId),
    }));

    res.json(formatted);
  } catch (error) {
    console.error('Error fetching user trades:', error);
    res.status(500).json({ error: 'Failed to fetch user trades' });
  }
});

// GET /api/trades/product/:productId - List all trades/chats for a specific product
router.get('/product/:productId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { productId } = req.params;
    const currentUserId = req.userId!;

    const trades = await prisma.tradeSession.findMany({
      where: {
        productId,
        OR: [{ buyerId: currentUserId }, { sellerId: currentUserId }],
      },
      include: {
        product: true,
        buyer: { select: { id: true, fullName: true, avatarUrl: true, phoneNumber: true } },
        seller: { select: { id: true, fullName: true, avatarUrl: true, phoneNumber: true } },
        chatMessages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      ...parsePaging(req.query, 100, 100),
    });

    const formatted = trades.map((t) => ({
      ...t,
      product: {
        ...t.product,
        images: JSON.parse(t.product.images || '[]'),
      },
      banner: getTradeBannerInfo(t, currentUserId),
    }));

    res.json(formatted);
  } catch (error) {
    console.error('Error fetching product trades:', error);
    res.status(500).json({ error: 'Failed to fetch product trades' });
  }
});
// POST /api/trades/:id/deposit - Customer locks the agreed price in the Central Escrow Vault (from wallet balance)
router.post('/:id/deposit', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { trade, amount } = await lockFunds(req.params.id, req.userId!, 'WALLET');

    await announceDeposit(trade, amount);

    res.json({ success: true, message: 'Funds secured in Central Account' });
  } catch (error) {
    if (sendEscrowError(res, error)) return;
    console.error('Deposit error:', error);
    res.status(500).json({ error: 'Failed to deposit into Central Safe Account' });
  }
});

// POST /api/trades/:id/receive - Customer confirms receipt; escrow released to Seller
router.post('/:id/receive', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { trade, amount, closedNegotiations } = await releaseToSeller(req.params.id, ['MONEY_IN_SAFE_HOLD'], {
      requireBuyerId: req.userId!,
      reason: 'Buyer confirmed receipt',
    });

    await announceTradeEvent({
      tradeId: trade.id,
      actorId: trade.buyerId,
      newStatus: 'COMPLETED',
      chat: {
        text: `🎉 OFFICIAL SYSTEM NOTICE: Customer confirmed product received! ${formatUzs(amount)} has been transferred from the Central Bank Account to Seller's balance. Trade is completed!`,
        eventType: 'PRODUCT_RECEIVED',
      },
      notify: {
        userIds: [trade.sellerId],
        title: '🎉 Product Received & Funds Released!',
        message: `Customer confirmed receipt of "${trade.product.title}". ${formatUzs(amount)} has been credited to your available balance!`,
        type: 'TRADE_RECEIVED',
      },
    });
    await announceClosedNegotiations(closedNegotiations);

    res.json({ success: true, message: 'Trade successfully completed and money sent to Seller' });
  } catch (error) {
    if (sendEscrowError(res, error)) return;
    console.error('Receive error:', error);
    res.status(500).json({ error: 'Failed to complete trade' });
  }
});

// POST /api/trades/:id/withdraw - Customer pulls escrowed money back (only before the seller ships)
router.post('/:id/withdraw', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { trade, amount } = await refundToBuyer(req.params.id, ['MONEY_IN_SAFE_HOLD'], {
      requireBuyerId: req.userId!,
      requireNotShipped: true,
      reason: 'Buyer withdrew before shipment',
    });

    await announceTradeEvent({
      tradeId: trade.id,
      actorId: trade.buyerId,
      newStatus: 'CANCELLED_WITHDRAWN',
      chat: {
        text: `⚠️ URGENT ALERT: Customer has withdrawn ${formatUzs(amount)} from the Central Safe Account! Trade cancelled — Seller DO NOT hand over or send the product!`,
        eventType: 'MONEY_WITHDRAWN',
      },
      notify: {
        userIds: [trade.sellerId],
        title: '⚠️ URGENT: Customer Withdrew Money!',
        message: `Customer withdrew ${formatUzs(amount)} from Central Account for "${trade.product.title}". Trade cancelled — DO NOT hand over or send the product!`,
        type: 'TRADE_WITHDRAWN',
      },
    });

    res.json({ success: true, message: 'Money withdrawn back to Customer account' });
  } catch (error) {
    if (sendEscrowError(res, error)) return;
    console.error('Withdraw error:', error);
    res.status(500).json({ error: 'Failed to withdraw money' });
  }
});

// POST /api/trades/:id/ship - Seller marks product as dispatched/handed over; starts auto-release timer
router.post('/:id/ship', requireAuth, async (req: AuthRequest, res) => {
  try {
    const tradeId = req.params.id;
    const trade = await prisma.tradeSession.findUnique({ where: { id: tradeId }, include: { product: true } });
    if (!trade) return res.status(404).json({ error: 'Trade not found' });
    if (trade.sellerId !== req.userId) {
      return res.status(403).json({ error: 'Only the seller can mark the product as shipped' });
    }

    const days = trade.product.productType === 'ONLINE' ? 1 : 5;
    const shippedAt = new Date();
    const autoReleaseAt = new Date(shippedAt.getTime() + days * 24 * 60 * 60 * 1000);

    const moved = await prisma.tradeSession.updateMany({
      where: { id: tradeId, sellerId: req.userId!, status: 'MONEY_IN_SAFE_HOLD', shippedAt: null },
      data: { shippedAt, autoReleaseAt },
    });
    if (moved.count !== 1) {
      return res
        .status(409)
        .json({ error: 'Trade is not awaiting shipment (already shipped, withdrawn or disputed)', code: 'INVALID_STATE' });
    }
    const updated = await prisma.tradeSession.findUnique({ where: { id: tradeId } });

    await announceTradeEvent({
      tradeId,
      actorId: trade.sellerId,
      newStatus: 'MONEY_IN_SAFE_HOLD',
      extra: { shippedAt, autoReleaseAt },
      chat: {
        text: `📦 SELLER UPDATE: Seller has dispatched/handed over "${trade.product.title}". Safe-Hold funds will auto-release in ${days} day(s) unless customer reports a problem.`,
        eventType: 'PRODUCT_SHIPPED',
      },
      notify: {
        userIds: [trade.buyerId],
        title: '📦 Product Dispatched / Handed Over!',
        message: `Seller marked "${trade.product.title}" as shipped. Please inspect and confirm receipt once received!`,
        type: 'TRADE_SHIPPED',
      },
    });

    res.json({ success: true, message: 'Product marked as shipped/delivered', trade: updated });
  } catch (error) {
    console.error('Ship error:', error);
    res.status(500).json({ error: 'Failed to mark product as shipped' });
  }
});

// PUT /api/trades/:id/price - Update agreed price during NEGOTIATING stage
router.put('/:id/price', requireAuth, async (req: AuthRequest, res) => {
  try {
    const tradeId = req.params.id;
    const numericPrice = Math.round(Number(req.body.agreedPrice));
    if (!Number.isFinite(numericPrice) || numericPrice <= 0 || numericPrice > 10_000_000_000) {
      return res.status(400).json({ error: 'Invalid price' });
    }

    const trade = await prisma.tradeSession.findUnique({ where: { id: tradeId } });
    if (!trade) return res.status(404).json({ error: 'Trade not found' });
    if (trade.buyerId !== req.userId && trade.sellerId !== req.userId) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    const moved = await prisma.tradeSession.updateMany({
      where: { id: tradeId, status: 'NEGOTIATING' },
      data: { agreedPrice: numericPrice },
    });
    if (moved.count !== 1) {
      return res.status(409).json({ error: 'Price can only be updated before deposit', code: 'INVALID_STATE' });
    }
    const updated = await prisma.tradeSession.findUnique({ where: { id: tradeId } });

    await announceTradeEvent({
      tradeId,
      actorId: req.userId!,
      extra: { agreedPrice: numericPrice },
      chat: {
        text: `💰 Kelishilgan narx yangilandi: ${formatUzs(numericPrice)}`,
        eventType: 'TERMS_AGREED',
      },
    });

    res.json({ success: true, trade: updated });
  } catch (error) {
    console.error('Update trade price error:', error);
    res.status(500).json({ error: 'Failed to update price' });
  }
});

// POST /api/trades/:id/cancel - Cancel trade during NEGOTIATING stage (no money involved)
router.post('/:id/cancel', requireAuth, async (req: AuthRequest, res) => {
  try {
    const tradeId = req.params.id;
    const trade = await prisma.tradeSession.findUnique({ where: { id: tradeId } });
    if (!trade) return res.status(404).json({ error: 'Trade not found' });
    if (trade.buyerId !== req.userId && trade.sellerId !== req.userId) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    const moved = await prisma.tradeSession.updateMany({
      where: { id: tradeId, status: 'NEGOTIATING' },
      data: { status: 'CANCELLED_WITHDRAWN', withdrawnAt: new Date() },
    });
    if (moved.count !== 1) {
      return res.status(409).json({ error: 'Only negotiating trades can be cancelled directly', code: 'INVALID_STATE' });
    }
    const updated = await prisma.tradeSession.findUnique({ where: { id: tradeId } });

    await announceTradeEvent({
      tradeId,
      actorId: req.userId!,
      newStatus: 'CANCELLED_WITHDRAWN',
      chat: {
        text: '❌ Savdo suhbati tomonlar tomonidan bekor qilindi.',
        eventType: 'MONEY_WITHDRAWN',
      },
    });

    res.json({ success: true, trade: updated });
  } catch (error) {
    console.error('Cancel trade error:', error);
    res.status(500).json({ error: 'Failed to cancel trade' });
  }
});

export default router;
