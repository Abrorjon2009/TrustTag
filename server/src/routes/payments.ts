import { Router } from 'express';
import { prisma } from '../db';
import { requireAuth, AuthRequest } from '../middleware/auth';
import { lockFunds, announceDeposit, sendEscrowError } from '../services/escrowService';

const router = Router();

// Merchant credentials. Until these are set (requires a registered legal entity),
// Payme/Click are reported as unavailable and NEVER move money.
const PAYME_MERCHANT_ID = process.env.PAYME_MERCHANT_ID || '';
const CLICK_MERCHANT_ID = process.env.CLICK_MERCHANT_ID || '';
const CLICK_SERVICE_ID = process.env.CLICK_SERVICE_ID || '';
const PAYMENT_RETURN_URL = process.env.PAYMENT_RETURN_URL || 'https://trusttag.uz/payment/callback';

const isRealCredential = (v: string) => !!v && !v.startsWith('sandbox_');
const paymeConfigured = () => isRealCredential(PAYME_MERCHANT_ID);
const clickConfigured = () => isRealCredential(CLICK_MERCHANT_ID) && isRealCredential(CLICK_SERVICE_ID);
export const sandboxTopupAllowed = () => process.env.ALLOW_SANDBOX_TOPUP === 'true';

// GET /api/payments/methods - Which payment methods are currently usable
router.get('/methods', (_req, res) => {
  res.json({
    wallet: true,
    payme: paymeConfigured(),
    click: clickConfigured(),
    sandboxTopup: sandboxTopupAllowed(),
  });
});

// POST /api/payments/initiate - Fund a trade's escrow
//  - WALLET: atomically locks the agreed price from the buyer's wallet into the Central Vault.
//  - PAYME / CLICK: returns a checkout URL only. Funds are locked exclusively by the
//    provider's verified webhook (not yet implemented), never by this endpoint.
router.post('/initiate', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { tradeSessionId, paymentMethod } = req.body as { tradeSessionId?: string; paymentMethod?: string };

    if (!tradeSessionId || typeof tradeSessionId !== 'string' || !paymentMethod) {
      return res.status(400).json({ error: 'Missing tradeSessionId or paymentMethod' });
    }

    if (paymentMethod === 'WALLET') {
      const { trade, amount } = await lockFunds(tradeSessionId, req.userId!, 'WALLET');
      await announceDeposit(trade, amount);
      const updated = await prisma.tradeSession.findUnique({ where: { id: trade.id } });
      return res.json({
        success: true,
        trade: updated,
        message: 'Deposit successful! Funds are now securely held in Central Safe Account.',
      });
    }

    if (paymentMethod === 'PAYME' || paymentMethod === 'CLICK') {
      const configured = paymentMethod === 'PAYME' ? paymeConfigured() : clickConfigured();
      if (!configured) {
        return res.status(503).json({
          error: `${paymentMethod} payments are not available yet. Please pay from your TrustTag wallet.`,
          code: 'PROVIDER_NOT_CONFIGURED',
        });
      }

      const trade = await prisma.tradeSession.findUnique({ where: { id: tradeSessionId } });
      if (!trade) return res.status(404).json({ error: 'Trade session not found' });
      if (trade.buyerId !== req.userId) {
        return res.status(403).json({ error: 'Only the buyer can deposit funds for this trade', code: 'FORBIDDEN' });
      }
      if (trade.status !== 'NEGOTIATING') {
        return res.status(409).json({ error: 'Trade is not awaiting deposit', code: 'INVALID_STATE' });
      }

      const amountUzs = trade.agreedPrice;
      const paymentUrl =
        paymentMethod === 'PAYME'
          ? `https://checkout.paycom.uz/${Buffer.from(
              `m=${PAYME_MERCHANT_ID};ac.trade_id=${trade.id};a=${Math.round(amountUzs * 100)};c=${PAYMENT_RETURN_URL}`
            ).toString('base64')}`
          : `https://my.click.uz/services/pay?service_id=${encodeURIComponent(CLICK_SERVICE_ID)}&merchant_id=${encodeURIComponent(
              CLICK_MERCHANT_ID
            )}&amount=${amountUzs}&transaction_param=${encodeURIComponent(trade.id)}&return_url=${encodeURIComponent(PAYMENT_RETURN_URL)}`;

      return res.json({
        provider: paymentMethod,
        amount: amountUzs,
        currency: 'UZS',
        paymentUrl,
        requiresRedirect: true,
      });
    }

    return res.status(400).json({ error: 'Unsupported payment method', code: 'UNSUPPORTED_METHOD' });
  } catch (error) {
    if (sendEscrowError(res, error)) return;
    console.error('Payment initiation error:', error);
    res.status(500).json({ error: 'Payment processing failed' });
  }
});

// POST /api/payments/payme/webhook - Payme Merchant JSON-RPC receiver
// TODO(payments): implement properly before enabling Payme:
//   - verify Basic auth header against PAYME_SECRET_KEY
//   - persist provider transactions (state machine: created / performed / cancelled)
//   - on PerformTransaction, credit buyer wallet + lockFundsTx inside ONE transaction,
//     idempotent on the Payme transaction id
// Until then this endpoint refuses every money-moving method.
router.post('/payme/webhook', (req, res) => {
  const id = req.body?.id ?? null;
  console.warn(`[Payme Webhook] Rejected method ${String(req.body?.method)} — integration not enabled`);
  return res.json({
    error: { code: -32504, message: { uz: 'Integratsiya yoqilmagan', ru: 'Интеграция не включена', en: 'Integration not enabled' } },
    id,
  });
});

export default router;
