import { Router } from 'express';
import { prisma } from '../db';
import { requireAuth, optionalAuth, AuthRequest } from '../middleware/auth';
import { parsePaging } from '../utils/pagination';
import { CENTRAL_VAULT_ID } from '../services/escrowService';
import { PUSH_TOKEN_PATTERN, registerPushToken, clearPushToken } from '../services/pushService';

const router = Router();

// Demo account switcher is only exposed outside production (or when explicitly enabled).
const DEMO_USER_LIST_ENABLED =
  process.env.NODE_ENV !== 'production' || process.env.ALLOW_DEMO_AUTH === 'true';

// GET /api/users - User directory for the demo switcher / admins. Public fields only:
// never phone numbers, emails or wallet balances.
router.get('/', optionalAuth, async (req: AuthRequest, res) => {
  try {
    if (!DEMO_USER_LIST_ENABLED && !req.user?.isAdmin) {
      return res.status(403).json({ error: 'Forbidden', code: 'FORBIDDEN' });
    }
    const users = await prisma.user.findMany({
      where: {
        id: { not: CENTRAL_VAULT_ID },
        isBanned: false,
      },
      select: {
        id: true,
        fullName: true,
        avatarUrl: true,
        isPhoneVerified: true,
        isEmailVerified: true,
        isAdmin: true,
        successfulSalesCount: true,
        successfulBuysCount: true,
        preferredLang: true,
      },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });
    res.json(users);
  } catch (error) {
    console.error('Fetch users error:', error);
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

// GET /api/users/:id - Single user public profile & reviews
router.get('/:id', async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.params.id },
      select: {
        id: true,
        fullName: true,
        avatarUrl: true,
        isPhoneVerified: true,
        isEmailVerified: true,
        isAdmin: true,
        isBanned: true,
        successfulSalesCount: true,
        successfulBuysCount: true,
        unresolvedReportsCount: true,
        preferredLang: true,
        createdAt: true,
        reviewsReceived: {
          include: {
            author: { select: { id: true, fullName: true, avatarUrl: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
        productsListed: {
          where: { status: 'AVAILABLE' },
          include: {
            seller: {
              select: {
                id: true,
                fullName: true,
                avatarUrl: true,
                isPhoneVerified: true,
                successfulSalesCount: true,
              },
            },
            itemRegion: true,
            itemCity: true,
          },
          take: 20,
        },
      },
    });

    if (!user) return res.status(404).json({ error: 'User not found' });

    // Compute average rating
    const avgRating = user.reviewsReceived.length > 0
      ? user.reviewsReceived.reduce((acc, r) => acc + r.rating, 0) / user.reviewsReceived.length
      : 5.0;

    res.json({
      ...user,
      averageRating: parseFloat(avgRating.toFixed(1)),
      productsListed: user.productsListed.map((p) => ({
        ...p,
        images: JSON.parse(p.images || '[]'),
        deliveryMethods: JSON.parse(p.deliveryMethods || '[]'),
      })),
    });
  } catch (error) {
    console.error('User profile error:', error);
    res.status(500).json({ error: 'Failed to fetch user profile' });
  }
});

// POST /api/users/review - Submit verified trade review
router.post('/review', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { tradeSessionId, rating, comment } = req.body;
    const authorId = req.userId!;
    const ratingNum = parseInt(rating, 10);

    if (!tradeSessionId || !Number.isInteger(ratingNum) || ratingNum < 1 || ratingNum > 5) {
      return res.status(400).json({ error: 'Missing review parameters' });
    }

    // Verify trade session is completed and author was a participant
    const trade = await prisma.tradeSession.findUnique({
      where: { id: tradeSessionId },
    });

    if (!trade) return res.status(404).json({ error: 'Trade not found' });
    if (trade.status !== 'COMPLETED') {
      return res.status(400).json({ error: 'Reviews are only allowed after a trade is successfully completed' });
    }

    // One review per trade (Review.tradeSessionId is @unique): the buyer rates the
    // seller. Letting the seller review too would let whoever posts first lock the
    // other side out. Two-way reviews need a schema change ([tradeSessionId, authorId]).
    if (trade.buyerId !== authorId) {
      return res.status(403).json({ error: 'Only the buyer of this trade can leave a review' });
    }

    // Check if review already exists
    const existing = await prisma.review.findUnique({
      where: { tradeSessionId },
    });

    if (existing) {
      return res.status(409).json({ error: 'A review has already been submitted for this trade' });
    }

    // The review target is always the other participant; never trust the client.
    const targetUserId = trade.sellerId;
    const trimmed = typeof comment === 'string' ? comment.trim().slice(0, 1000) : '';

    const review = await prisma.review.create({
      data: {
        tradeSessionId,
        authorId,
        targetUserId,
        rating: ratingNum,
        comment: trimmed || null,
      },
    });

    res.status(201).json(review);
  } catch (error: any) {
    // Two concurrent submits both pass the findUnique check; the unique index catches the second.
    if (error?.code === 'P2002') {
      return res.status(409).json({ error: 'A review has already been submitted for this trade' });
    }
    console.error('Review error:', error);
    res.status(500).json({ error: 'Failed to submit review' });
  }
});

// GET /api/users/:id/favorites - Get user's saved/favorite products
router.get('/:id/favorites', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (req.userId !== req.params.id && !req.user?.isAdmin) {
      return res.status(403).json({ error: 'Unauthorized' });
    }
    const favorites = await prisma.favorite.findMany({
      where: { userId: req.params.id },
      include: {
        product: {
          include: {
            seller: {
              select: {
                id: true,
                fullName: true,
                avatarUrl: true,
                isPhoneVerified: true,
                successfulSalesCount: true,
              },
            },
            itemCity: true,
          },
        },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...parsePaging(req.query, 100, 100),
    });

    const formatted = favorites.map((f) => ({
      ...f.product,
      images: JSON.parse(f.product.images || '[]'),
      deliveryMethods: JSON.parse(f.product.deliveryMethods || '[]'),
      isFavorite: true,
    }));

    res.json(formatted);
  } catch (error) {
    console.error('Fetch favorites error:', error);
    res.status(500).json({ error: 'Failed to fetch favorites' });
  }
});

// POST /api/users/:id/favorites/toggle - Save or unsave a product
router.post('/:id/favorites/toggle', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { productId } = req.body;
    const userId = req.params.id;
    if (req.userId !== userId) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    if (!productId) return res.status(400).json({ error: 'Missing productId' });

    const existing = await prisma.favorite.findUnique({
      where: {
        userId_productId: { userId, productId },
      },
    });

    if (existing) {
      await prisma.favorite.delete({
        where: { id: existing.id },
      });
      return res.json({ isFavorite: false, message: 'Removed from favorites' });
    } else {
      await prisma.favorite.create({
        data: { userId, productId },
      });
      return res.json({ isFavorite: true, message: 'Saved to favorites' });
    }
  } catch (error) {
    console.error('Toggle favorite error:', error);
    res.status(500).json({ error: 'Failed to toggle favorite' });
  }
});

// GET /api/users/:id/notifications - Get in-app notifications
router.get('/:id/notifications', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (req.userId !== req.params.id && !req.user?.isAdmin) {
      return res.status(403).json({ error: 'Unauthorized' });
    }
    const notifications = await prisma.notification.findMany({
      where: { userId: req.params.id },
      orderBy: { createdAt: 'desc' },
      take: 40,
    });
    const unreadCount = await prisma.notification.count({
      where: { userId: req.params.id, isRead: false },
    });
    res.json({ notifications, unreadCount });
  } catch (error) {
    console.error('Fetch notifications error:', error);
    res.status(500).json({ error: 'Failed to fetch notifications' });
  }
});

// POST /api/users/:id/notifications/mark-read - Mark all or specific notification as read
router.post('/:id/notifications/mark-read', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (req.userId !== req.params.id) {
      return res.status(403).json({ error: 'Unauthorized' });
    }
    const { notificationId } = req.body;
    if (notificationId) {
      // Scoped to the owner so users can't touch other users' notifications.
      await prisma.notification.updateMany({
        where: { id: String(notificationId), userId: req.params.id },
        data: { isRead: true },
      });
    } else {
      await prisma.notification.updateMany({
        where: { userId: req.params.id, isRead: false },
        data: { isRead: true },
      });
    }
    res.json({ success: true });
  } catch (error) {
    console.error('Mark read error:', error);
    res.status(500).json({ error: 'Failed to mark notifications read' });
  }
});

// POST /api/users/push-token - Register this device's Expo push token for the signed-in user.
router.post('/push-token', requireAuth, async (req: AuthRequest, res) => {
  try {
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (!PUSH_TOKEN_PATTERN.test(token) || token.length > 200) {
      return res.status(400).json({ error: 'Invalid push token', code: 'INVALID_PUSH_TOKEN' });
    }
    await registerPushToken(req.userId!, token);
    res.json({ success: true });
  } catch (error) {
    console.error('Register push token error:', error);
    res.status(500).json({ error: 'Failed to register push token' });
  }
});

// DELETE /api/users/push-token - Stop pushes to the signed-in user's device (on logout).
router.delete('/push-token', requireAuth, async (req: AuthRequest, res) => {
  try {
    await clearPushToken(req.userId!);
    res.json({ success: true });
  } catch (error) {
    console.error('Clear push token error:', error);
    res.status(500).json({ error: 'Failed to clear push token' });
  }
});

export default router;

