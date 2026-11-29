import crypto from 'crypto';

/**
 * Free starting balance (UZS) credited to every new user's wallet.
 * Testing aid only — set WELCOME_BALANCE=0 (or leave unset) at launch.
 */
export function getWelcomeBalance(): number {
  const raw = process.env.WELCOME_BALANCE?.trim();
  if (!raw) return 0;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) {
    console.warn(`⚠️ Invalid WELCOME_BALANCE "${raw}" — using 0`);
    return 0;
  }
  return Math.floor(value);
}

/**
 * Nested `wallet.create` payload for a brand-new user.
 * When a welcome balance is configured, the credit is recorded in the ledger
 * in the same write, keyed by the (pre-generated) wallet id so it can never
 * be applied twice.
 */
export function newUserWalletCreate() {
  const walletId = crypto.randomUUID();
  const welcome = getWelcomeBalance();

  return {
    id: walletId,
    currency: 'UZS',
    availableBalance: welcome,
    safeHoldBalance: 0,
    frozenBalance: 0,
    ...(welcome > 0 && {
      destEntries: {
        create: {
          amount: welcome,
          currency: 'UZS',
          txType: 'WELCOME_BONUS',
          paymentProvider: 'WALLET',
          idempotencyKey: `welcome_bonus_${walletId}`,
          notes: 'Welcome balance (testing)',
        },
      },
    }),
  };
}
