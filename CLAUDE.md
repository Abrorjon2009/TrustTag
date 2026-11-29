# TrustTag (formerly SafeTrade) — P2P escrow marketplace for Uzbekistan (UZS)

Monorepo: `server/` (Express + Prisma + Socket.IO) and `mobile/` (Expo SDK 58, RN 0.88, React 19.3, react-native-web).
README.md is outdated (still says SafeTrade/SQLite/demo switcher) — trust the code, not the README.

## Commands
- Root: `npm run dev:server`, `npm run web`, `npm run dev:mobile`, `npm run build:android`, `npm run build`, `npm start`
- Server type-check: `cd server && npx tsc --noEmit`
- Mobile type-check: `cd mobile && npx tsc --noEmit` (and `npx expo lint` per mobile/AGENTS.md — ESLint not configured yet)
- Prisma: `cd server && npx prisma generate` / `npx prisma migrate dev` (postinstall runs generate + tsc)
- No test suite exists yet.

## DANGER: environment
- `server/.env` points at the **live Supabase Postgres** (pooler + DIRECT_URL). Never print its contents. Never run migrations, seed, or write-tests against it without asking.
- Escrow cron (moves funds every 10 min) and Telegram long-polling (steals updates from the prod bot) are gated by `ENABLE_ESCROW_CRON` / `ENABLE_TELEGRAM_POLLING`; both default ON only when NODE_ENV=production. Booting locally still hits the live DB until server/.env points at a dev DB.
- `prisma/seed.ts` **deletes all data** before seeding. Never run it against prod.
- All server env vars are documented in `server/.env.example`.
- Deploy: Render (`render.yaml`, service `trusttag-backend`, NODE_ENV=production, health `/health`, PORT default 4000). Mobile: EAS, Android package `com.trusttag.market`.

## Server layout (`server/src`)
- `index.ts` mounts `/api/{auth,payments,upload,locations,products,trades,disputes,wallets,users}` + `/health`; starts socket, cron, Telegram polling.
- `middleware/auth.ts`: `requireAuth`, `optionalAuth`, `AuthRequest`. JWT_SECRET has a hardcoded fallback.
- `routes/auth.ts`: phone OTP, email OTP/password (scrypt), Google, Telegram (widget hash + bot deep-link sessions), demo-login, delete-account (soft).
- `services/`: emailService (nodemailer, dev simulation), smsService (Eskiz or DEV log), telegramBotService (in-memory session Maps).
- `cron/escrowJob.ts`: auto-release of MONEY_IN_SAFE_HOLD after `autoReleaseAt` unless active dispute.
- `socket/index.ts`: rooms `trade_{id}`, `user_{id}`; events `trade_status_updated` + `trade_status_changed` (both emitted), `notification`, `new_message`. No auth.

## Domain model
- Escrow "Central Vault" user id `00000000-0000-0000-0000-000000000000`; its wallet.safeHoldBalance holds escrowed funds.
- Wallet: availableBalance / safeHoldBalance / frozenBalance (Float!). LedgerEntry has unique idempotencyKey.
- Trade: NEGOTIATING → MONEY_IN_SAFE_HOLD → COMPLETED | CANCELLED_WITHDRAWN | UNDER_INVESTIGATION.
- Dispute: OPEN_PENDING, INVESTIGATING, RESOLVED_SELLER_PAID, RESOLVED_BUYER_REFUNDED, DISMISSED; admin actions PAY_SELLER, REFUND_BUYER, BAN_ACCUSED, DISMISS.
- Statuses are plain strings (not enums); `images`/`deliveryMethods` are JSON strings.
- Two deposit paths exist (`/trades/:id/deposit` and `/payments/initiate`) with different behavior — consolidate.

## Mobile layout (`mobile/`)
- `App.tsx` (~2.3k lines) holds all tabs (MARKETPLACE, MY_TRADES, WALLET, PROFILE) + modal state. No router yet.
- `src/api/client.ts`: `request()` wrapper + `api` object; base URL from `EXPO_PUBLIC_API_URL` else localhost / 10.0.2.2.
- `src/context/AuthContext.tsx`: token persisted **only on web (localStorage)**; native loses session on restart.
- `src/components/*Modal.tsx`: each screen is a modal. `WebModalFrame` wraps modals on web. AuthModal is ~2.6k lines.
- i18n: `src/locales/i18n.tsx`, default `uz`. Keep uz/ru/en keys in sync; no hardcoded user-facing strings.
- Follow `mobile/AGENTS.md`: check Expo v58 docs, install with `npx expo install`, never hand-edit android/ios.

## Conventions
- All money mutations must happen inside one `prisma.$transaction` with the status check **inside** the transaction (conditional `updateMany` on status), and a deterministic idempotency key.
- Never trust client-sent identity fields (senderId, resolvedBy, targetUserId) — derive from `req.userId`.
- Windows dev machine; files have mixed LF/CRLF.
