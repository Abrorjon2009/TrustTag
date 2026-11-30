import cron from 'node-cron';
import { prisma } from '../db';
import {
  CENTRAL_VAULT_ID,
  EscrowError,
  releaseToSeller,
  announceTradeEvent,
  announceClosedNegotiations,
  formatUzs,
} from '../services/escrowService';

/**
 * Auto-release: once a shipped trade's delivery window (`autoReleaseAt`) has
 * elapsed without the buyer confirming or disputing, pay the seller.
 *
 * All money movement goes through escrowService.releaseToSeller, which re-checks
 * status + autoReleaseAt inside the transaction and uses a deterministic ledger
 * key — so overlapping cron runs, multiple server instances, or a buyer
 * confirming at the same moment can never double-pay.
 */
export async function runEscrowAutoRelease() {
  const now = new Date();
  const candidates = await prisma.tradeSession.findMany({
    where: {
      status: 'MONEY_IN_SAFE_HOLD',
      autoReleaseAt: { lte: now },
      withdrawnAt: null,
    },
    select: {
      id: true,
      disputes: {
        where: { status: { in: ['OPEN_PENDING', 'INVESTIGATING'] } },
        select: { id: true },
      },
    },
  });

  if (candidates.length === 0) return;
  console.log(`⏰ Escrow Cron: ${candidates.length} trade(s) eligible for auto-release`);

  for (const c of candidates) {
    if (c.disputes.length > 0) {
      console.log(`⚠️ Trade ${c.id} has an active dispute. Skipping auto-release.`);
      continue;
    }

    try {
      const { trade, amount, closedNegotiations } = await releaseToSeller(c.id, ['MONEY_IN_SAFE_HOLD'], {
        extraWhere: { autoReleaseAt: { lte: now } },
        reason: 'Auto-release after delivery window elapsed',
      });

      await announceTradeEvent({
        tradeId: trade.id,
        actorId: CENTRAL_VAULT_ID,
        newStatus: 'COMPLETED',
        extra: { completedAt: new Date() },
        chat: {
          text: `🎉 Trade auto-completed! Delivery window elapsed without dispute. ${formatUzs(amount)} has been paid to the Seller.`,
          eventType: 'PRODUCT_RECEIVED',
        },
        notify: {
          userIds: [trade.sellerId],
          title: '💵 Auto-Release Payout Received!',
          message: `Your trade for "${trade.product.title}" has been completed! ${formatUzs(amount)} is now available in your wallet.`,
          type: 'TRADE_RECEIVED',
        },
      });
      await announceClosedNegotiations(closedNegotiations);

      console.log(`✅ Escrow auto-release successful for trade: ${trade.id}`);
    } catch (err) {
      if (err instanceof EscrowError && err.httpStatus === 409) {
        // Trade moved on (buyer confirmed, disputed, or another instance released it) — nothing to do.
        continue;
      }
      console.error(`❌ Escrow auto-release failed for trade ${c.id}:`, err);
    }
  }
}

let running = false;

export function startEscrowCronJobs() {
  // Every 10 minutes. `running` prevents overlapping runs within this process;
  // cross-instance safety comes from the conditional updates in escrowService.
  cron.schedule('*/10 * * * *', async () => {
    if (running) return;
    running = true;
    try {
      await runEscrowAutoRelease();
    } catch (err) {
      console.error('Error in escrow auto-release cron:', err);
    } finally {
      running = false;
    }
  });

  console.log('⏰ Escrow auto-release cron job initialized');
}
