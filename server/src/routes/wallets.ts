import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { prisma } from '../db';
import { requireAuth, AuthRequest } from '../middleware/auth';
import { ensureWallet, EscrowError, sendEscrowError, TX_OPTIONS, formatUzs } from '../services/escrowService';
import { sandboxTopupAllowed } from './payments';

const router = Router();

const SANDBOX_TOPUP_MAX = Number(process.env.SANDBOX_TOPUP_MAX) > 0 ? Number(process.env.SANDBOX_TOPUP_MAX) : 5_000_000;
const MIN_CASH_OUT = 10_000;
const MAX_AMOUNT = 10_000_000_000;

/** Parse a positive whole-UZS amount, or null if invalid. */
function parseAmount(raw: unknown): number | null {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n) || n <= 0 || n > MAX_AMOUNT) return null;
  return n;
}

// GET /api/wallets/:userId - Get wallet details & ledger transactions
router.get('/:userId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { userId } = req.params;
    if (req.userId !== userId && !req.user?.isAdmin) {
      return res.status(403).json({ error: 'Unauthorized wallet access' });
    }

    let wallet = await prisma.wallet.findUnique({
      where: { userId },
    });

    if (!wallet) {
      wallet = await prisma.wallet.create({
        data: {
          userId,
          availableBalance: 0.0,
        },
      });
    }

    // Fetch user's active safe hold in trades (buying + selling)
    const activeBuyerTrades = await prisma.tradeSession.findMany({
      where: { buyerId: userId, status: 'MONEY_IN_SAFE_HOLD' },
    });
    const buyerLockedTotal = activeBuyerTrades.reduce((sum, t) => sum + t.agreedPrice, 0);

    const activeSellerTrades = await prisma.tradeSession.findMany({
      where: { sellerId: userId, status: 'MONEY_IN_SAFE_HOLD' },
    });
    const sellerIncomingTotal = activeSellerTrades.reduce((sum, t) => sum + t.agreedPrice, 0);

    // Fetch ledger transaction history
    const transactions = await prisma.ledgerEntry.findMany({
      where: {
        OR: [
          { sourceWalletId: wallet.id },
          { destWalletId: wallet.id },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    res.json({
      wallet,
      buyerLockedTotal,
      sellerIncomingTotal,
      transactions: transactions.map((tx) => ({
        ...tx,
        // Cash-out requests store the full payout card; only ever expose the last 4 digits.
        externalTxId:
          tx.txType === 'CASH_OUT_REQUEST' && tx.externalTxId ? `**** ${tx.externalTxId.slice(-4)}` : tx.externalTxId,
        isCredit: tx.destWalletId === wallet?.id,
      })),
    });
  } catch (error) {
    console.error('Wallet error:', error);
    res.status(500).json({ error: 'Failed to fetch wallet info' });
  }
});

// POST /api/wallets/:userId/topup - SANDBOX ONLY test credit.
// Real top-ups will arrive through verified Payme/Click webhooks. Until then this
// endpoint is disabled unless ALLOW_SANDBOX_TOPUP=true, and capped per request.
router.post('/:userId/topup', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { userId } = req.params;
    if (req.userId !== userId) {
      return res.status(403).json({ error: 'Unauthorized wallet operation' });
    }
    if (!sandboxTopupAllowed()) {
      return res.status(403).json({
        error: 'Wallet top-up is not available yet. Card payments are coming soon.',
        code: 'TOPUP_DISABLED',
      });
    }

    const amt = parseAmount(req.body?.amount);
    if (amt === null) return res.status(400).json({ error: 'Invalid top-up amount' });
    if (amt > SANDBOX_TOPUP_MAX) {
      return res.status(400).json({ error: `Test top-up is limited to ${formatUzs(SANDBOX_TOPUP_MAX)}`, code: 'TOPUP_LIMIT' });
    }

    const wallet = await prisma.$transaction(async (tx) => {
      const w = await ensureWallet(tx, userId);
      const updated = await tx.wallet.update({
        where: { id: w.id },
        data: { availableBalance: { increment: amt }, version: { increment: 1 } },
      });
      await tx.ledgerEntry.create({
        data: {
          destWalletId: w.id,
          amount: amt,
          txType: 'DEPOSIT_TOPUP',
          paymentProvider: 'SANDBOX',
          idempotencyKey: `topup_${uuidv4()}`,
          notes: `Sandbox test top-up of ${formatUzs(amt)}`,
        },
      });
      return updated;
    }, TX_OPTIONS);

    res.json(wallet);
  } catch (error) {
    console.error('Topup error:', error);
    res.status(500).json({ error: 'Failed to process top-up' });
  }
});

// POST /api/wallets/:userId/withdraw-bank - Request a cash-out to a bank card.
// The balance is debited atomically now; the actual bank transfer is performed
// manually by an admin, who matches the CASH_OUT_REQUEST ledger entry.
router.post('/:userId/withdraw-bank', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { userId } = req.params;
    if (req.userId !== userId) {
      return res.status(403).json({ error: 'Unauthorized wallet operation' });
    }

    const amt = parseAmount(req.body?.amount);
    if (amt === null) return res.status(400).json({ error: 'Invalid withdrawal amount' });
    if (amt < MIN_CASH_OUT) {
      return res.status(400).json({ error: `Minimum withdrawal is ${formatUzs(MIN_CASH_OUT)}`, code: 'BELOW_MINIMUM' });
    }

    const card = String(req.body?.bankCardNumber ?? '').replace(/\D/g, '');
    if (card.length !== 16) {
      return res.status(400).json({ error: 'Enter a valid 16-digit card number', code: 'INVALID_CARD' });
    }
    const last4 = card.slice(-4);

    const updated = await prisma.$transaction(async (tx) => {
      const w = await ensureWallet(tx, userId);
      const debited = await tx.wallet.updateMany({
        where: { id: w.id, availableBalance: { gte: amt } },
        data: { availableBalance: { decrement: amt }, version: { increment: 1 } },
      });
      if (debited.count !== 1) {
        throw new EscrowError('INSUFFICIENT_FUNDS', 400, 'Insufficient available balance');
      }
      await tx.ledgerEntry.create({
        data: {
          sourceWalletId: w.id,
          amount: amt,
          txType: 'CASH_OUT_REQUEST',
          idempotencyKey: `cashout_${uuidv4()}`,
          // Full card number is needed by the admin to pay out; GET /:userId masks it to the last 4.
          externalTxId: card,
          notes: `Cash-out request: ${formatUzs(amt)} to card ending in ${last4} (pending manual payout)`,
        },
      });
      return tx.wallet.findUnique({ where: { id: w.id } });
    }, TX_OPTIONS);

    res.json(updated);
  } catch (error) {
    if (sendEscrowError(res, error)) return;
    console.error('Withdraw bank error:', error);
    res.status(500).json({ error: 'Failed to withdraw to bank' });
  }
});

export default router;
