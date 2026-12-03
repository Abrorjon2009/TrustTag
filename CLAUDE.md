# TrustTag (formerly SafeTrade) — P2P escrow marketplace for Uzbekistan (UZS)

Monorepo: `server/` (Express + Prisma 5.22 + Socket.IO, Supabase Postgres) and `mobile/` (Expo SDK 58, RN 0.88, React 19.3, react-native-web).
README.md is outdated (SafeTrade/SQLite/demo switcher) — trust the code.
Owner is a solo dev; Claude acts as CEO: decide autonomously, $0 budget (free tiers only), target Google Play. Ask the user only for things Claude can't do (signups, payments). Never push or deploy without saying so first.

## Context hygiene (READ FIRST — sessions have died from context overflow)
- NEVER read these whole: `mobile/App.tsx` (~2.3k lines), `mobile/src/components/AuthModal.tsx` (~2.6k), `mobile/src/locales/i18n.tsx`, `server/src/routes/auth.ts`, `server/prisma/schema.prisma`. Grep first, then Read with `offset`/`limit` (≤150 lines).
- Read files >300 lines in chunks. Don't re-read a file you just edited.
- Pipe noisy commands: `npx tsc --noEmit 2>&1 | head -40`, `git diff --stat` (not full diff), `git log --oneline -10`.
- Use the Explore agent for broad "where is X" searches so file dumps stay out of the main context.
- Commit after each finished item so a fresh session can resume from git + the plan memory file.

## Commands
- Root: `npm run dev:server`, `npm run web`, `npm run dev:mobile`, `npm run build:android`, `npm run build`, `npm start`
- Type-check: `cd server && npx tsc --noEmit` and `cd mobile && npx tsc --noEmit` (ESLint not configured yet).
- Prisma: `npx prisma generate` (postinstall runs generate + tsc). No test suite yet.
- Git: do phase 5 on branch `phase-5-redesign` (from `main`); `main` is the PR base and pushing it deploys Render + Vercel. The user tests only the web build on Vercel (builds from `main`): before asking them to test, push the branch and fast-forward + push `main` (standing permission; say so in the message). Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## DANGER: environment
- `server/.env` = **live Supabase prod DB**. Never print it. Never run migrations, seed, or write-tests without asking. Don't boot the server locally (it would hit prod). Avoid schema migrations (no dev DB; the user declined one).
- `prisma/seed.ts` **deletes all data**. Never run it against prod.
- Escrow cron (every 10 min) and Telegram long-polling are gated by `ENABLE_ESCROW_CRON` / `ENABLE_TELEGRAM_POLLING` (default ON only when NODE_ENV=production).
- Env vars are documented in `server/.env.example`; keep it in sync when adding any.
- Deploy: Render (`render.yaml`, service `trusttag-backend`, health `/health`, PORT 4000). Mobile: EAS, Android package `com.trusttag.market`.

## Server (`server/src`)
- `index.ts` mounts `/api/{auth,payments,upload,locations,products,trades,disputes,wallets,users}` + `/health`; exports `io`. `db.ts` exports `prisma`.
- `middleware/auth.ts`: `requireAuth` sets `req.userId` and `req.user` (full Prisma User incl. `fullName`, `isAdmin`; rejects banned users); also `optionalAuth`, `AuthRequest`. JWT_SECRET is required in production (dev-only fallback); `verifyAccessToken` rejects refresh tokens.
- `routes/auth.ts`: phone OTP, email OTP/password (scrypt), Google, Telegram (widget hash always verified outside local demo; bot deep-link sessions issued by `POST /telegram/session`, single-use, read once via `check-session`), demo-login, soft delete-account. Email goes via the Brevo API.
- `services/escrowService.ts` — **the only place money moves for trades**:
  - Exports: `CENTRAL_VAULT_ID`, `Tx`, `TX_OPTIONS` ({maxWait:15000, timeout:25000}), `EscrowError(code, httpStatus, msg)`, `sendEscrowError(res, err): boolean`, `ensureVault(tx)`, `ensureWallet(tx, userId)`.
  - `lockFunds[Tx](tradeId, buyerId, paymentMethod='WALLET')`: NEGOTIATING → MONEY_IN_SAFE_HOLD, buyer available → vault safeHold. Key `escrow_lock_${tradeId}`.
  - `releaseToSeller[Tx](tx, tradeId, fromStatuses, {requireBuyerId?, extraWhere?, reason?})` → COMPLETED, vault → seller, product SOLD, success counters. Key `escrow_release_${tradeId}`. Returns `{trade, amount}`.
  - `refundToBuyer[Tx](tx, tradeId, fromStatuses, {requireBuyerId?, requireNotShipped?, reason?})` → CANCELLED_WITHDRAWN + withdrawnAt, vault → buyer, product back to AVAILABLE. Key `escrow_refund_${tradeId}`.
  - `announceTradeEvent({tradeId, actorId, newStatus?, chat?:{text,eventType}, notify?:{userIds,title,message,type}, extra?})` runs post-commit and never throws. Also `announceDeposit(trade, amount)` and `formatUzs(n)`.
- Other services: emailService, smsService (Eskiz/DEV log), telegramBotService (in-memory session Maps).
- `cron/escrowJob.ts`: releaseToSeller from MONEY_IN_SAFE_HOLD after `autoReleaseAt` (set at ship), skips active disputes, try/catch per trade.
- `routes/payments.ts`: `GET /methods`; `/initiate`: WALLET → lockFunds; PAYME/CLICK return a checkout URL or 503 PROVIDER_NOT_CONFIGURED; UZCARD_HUMO rejected. The Payme webhook always returns -32504 (not implemented). Exports `sandboxTopupAllowed`.
- `routes/wallets.ts`: topup only if `ALLOW_SANDBOX_TOPUP=true` (403 TOPUP_DISABLED, 400 TOPUP_LIMIT over `SANDBOX_TOPUP_MAX`). withdraw-bank is atomic, with a 10,000 UZS minimum (BELOW_MINIMUM) and a 16-digit card (INVALID_CARD). Card numbers are masked in GET.
- `socket/index.ts`: rooms `trade_{id}`, `user_{id}`; events `trade_status_updated` + `trade_status_changed` (both emitted), `notification`, `new_message`. Handshake JWT auth (`auth: {token}`); anonymous sockets connect but can't join rooms; trade rooms need participant/admin; senderId comes from the token.

## Domain model
- Central Vault user `00000000-0000-0000-0000-000000000000`; its wallet's `safeHoldBalance` holds all escrow.
- Wallet: `availableBalance / safeHoldBalance / frozenBalance` (Float) + `version`. LedgerEntry: `tradeSessionId?, sourceWalletId?, destWalletId?, amount, currency, txType, paymentProvider?, externalTxId?, idempotencyKey @unique, notes?`.
- txTypes: ESCROW_LOCK, ESCROW_RELEASE_PAYOUT, ESCROW_REFUND_WITHDRAWAL, DEPOSIT_TOPUP, CASH_OUT_REQUEST, WELCOME_BONUS, DISPUTE_FREEZE / DISPUTE_PAYOUT / DISPUTE_UNFREEZE.
- Trade: NEGOTIATING → MONEY_IN_SAFE_HOLD → COMPLETED | CANCELLED_WITHDRAWN | UNDER_INVESTIGATION (timestamps depositedAt, shippedAt, withdrawnAt, disputedAt, autoReleaseAt).
- Dispute: `tradeSessionId, reporterId, accusedId, reasonCode, description, status, adminNotes?, resolvedBy?, resolvedAt?, evidence[] {uploaderId, fileUrl, fileType}`. Statuses OPEN_PENDING, INVESTIGATING, RESOLVED_SELLER_PAID, RESOLVED_BUYER_REFUNDED, DISMISSED. Admin actions PAY_SELLER, REFUND_BUYER, BAN_ACCUSED, DISMISS.
- Statuses are plain strings; `images`/`deliveryMethods` are JSON strings. `WELCOME_BALANCE` env gives new users a ledgered bonus.

## Mobile (`mobile/`)
- Expo Router: routes in `src/app` ((tabs): index, my-trades, sell, wallet, profile + deep links trade/product/seller), screens in `src/screens`, UI primitives + design tokens in `src/components/ui`. Modal state lives in `AppModalsContext`.
- `src/api/client.ts`: `request()` + `api` object; base URL from `EXPO_PUBLIC_API_URL`, else localhost / 10.0.2.2.
- `src/context/AuthContext.tsx`: token persisted **only on web**; native loses the session on restart.
- `src/components/*Modal.tsx`: each screen is a modal, wrapped by `WebModalFrame` on web. PaymentModal (~480 lines) is used by ChatTradeModal and WalletModal.
- i18n: `src/locales/i18n.tsx` (`TRANSLATIONS = {uz, ru, en}`, default uz). Keep keys in sync; no hardcoded user-facing strings.
- Follow `mobile/AGENTS.md`: check the Expo v58 docs, install with `npx expo install`, never hand-edit android/ios.

## Conventions (money & security)
- Every money mutation: one `prisma.$transaction(fn, TX_OPTIONS)`; the status check goes **inside** it as a conditional `updateMany` (count !== 1 → `EscrowError` 409); debits use a `gte` guard; deterministic idempotency key (never Date.now()); socket/chat side effects run after commit.
- Never trust client identity fields (senderId, resolvedBy, targetUserId, userId) — derive them from `req.userId` / `req.user`.
- Route catch blocks: `if (sendEscrowError(res, err)) return;` then a generic 500.
- Windows machine; files have mixed LF/CRLF.

## Current work
Roadmap: phase 1 security/money → 2 broken features → 3 missing features (Payme/Click, image storage, push) → 4 UI + Expo Router → 5 full visual redesign from scratch (anti "AI slop"; plan in auto-memory `phase5-redesign-plan.md`) → 6 tests/CI.
Phase 1 is complete and merged to `main` (befb930, deployed to Render). Its leftovers and user to-dos are in the auto-memory file `phase1-escrow-plan.md`.
Phase 2 is complete and merged to `main` (2597336). Payme/Click is deferred to the very end of the roadmap; work only on items with no outside signup needed. Item commits and follow-ups are in the auto-memory file `phase2-plan.md`. Pagination helper: `server/src/utils/pagination.ts` (`parsePaging`). Phase 3 is complete and merged to `main` (bdc2370): modals, Supabase Storage uploads (`services/storageService.ts`), push notifications (`services/pushService.ts`, token in `User.firebaseUid`; mobile `src/utils/pushNotifications.ts`). Account setup is DONE: EAS project (org `trusttagg`), Firebase `google-services.json`, FCM V1 key, and the `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` values in server/.env and Render. Follow-ups are in the auto-memory file `phase3-plan.md`. Phase 4 (UI overhaul: Expo Router split of App.tsx + design system) is complete and merged to `main` (fast-forward, 2026-12-03). Routes live in `mobile/src/app` (expo-router), screens in `mobile/src/screens`, UI primitives in `mobile/src/components/ui`. Follow-ups are in the auto-memory file `phase4-plan.md`.
Phase 5 (full redesign) is APPROVED and split into sub-phases 5.1–5.14 in `docs/phase5-plan.md`. That doc is the source of truth: tokens, motion, navigation/InboxContext, creative ideas, per-sub-phase scope + checks, and a status table. The user clears the session between sub-phases. Resume from that table and git, and update the table and commit after each sub-phase.
