# Phase 5: full visual redesign

Branch: `phase-5-redesign` (from `main`). One sub-phase per session; each ends with a commit and a tick in the status table below.
Approved design board: https://claude.ai/artifact/6UwfC4tbwNYNVxwfsU89jg (Palette, Type, Home feed, Trade light, Trade dark).
Scope: `mobile/` only. **No server changes, no schema changes, no money logic changes.** Behaviour stays identical; only how it looks, moves and is reached changes.

## How to resume (read this first in a fresh session)
1. `git checkout phase-5-redesign && git log --oneline -8`.
2. Find the first unticked row in **Status**, read only that section of this file.
3. Obey CLAUDE.md context hygiene: grep first, read big files (AuthModal, i18n.tsx, ChatTradeModal, AddProductModal, screenStyles.ts) in ≤150-line chunks.
4. Finish → run the checks → commit → tick the row (same commit) → **push** → stop and tell the user what to look at.
5. **The user tests only the web build on Vercel** (https://trusttag-mobile.vercel.app/), which builds from `main`. Before asking them to test anything: `git push origin phase-5-redesign`, then `git checkout main && git merge --ff-only phase-5-redesign && git push origin main && git checkout phase-5-redesign`. Say in the message that it was pushed (Render also redeploys; harmless, the server is unchanged). Standing permission from the user, 2026-12-03.

Checks for every sub-phase:
- `cd mobile && npx tsc --noEmit 2>&1 | head -40` (must be clean)
- `cd mobile && npx expo export -p web 2>&1 | tail -5` (must build; delete `dist/` after)
- After any install: `cd mobile && npx expo-doctor 2>&1 | tail -15`
- New strings go into all three of uz/ru/en in `src/locales/i18n.tsx` (uz uses U+02BB in oʻ/gʻ).

## Status
| # | Sub-phase | Done |
|---|---|---|
| 5.1 | Foundation: deps, fonts, tokens, motion | ✅ |
| 5.2 | Primitives | ✅ |
| 5.3 | Navigation + InboxContext (badges, action strip) | ✅ |
| 5.4 | Home feed | ✅ |
| 5.5 | Product detail + seller profile | ✅ |
| 5.6 | Trade room (plum panel + chat) | ✅ |
| 5.7 | Savdolarim inbox | ✅ |
| 5.8 | Wallet ("the vault") | ✅ |
| 5.9 | Sell flow | ✅ |
| 5.10 | Profile + my listings | ✅ |
| 5.11 | Notifications | ☐ |
| 5.12 | Remaining modals | ☐ |
| 5.13 | Payment + Auth | ☐ |
| 5.14 | Dark mode, a11y, perf, cleanup | ☐ |

---

## Design system (the contract every sub-phase follows)

### Colour tokens
| Token | Light | Dark | Use |
|---|---|---|---|
| paper | #F4F2EE | #141113 | page background |
| surface | #FFFFFF | #1E1A1D | inputs, sheets, rows, tab bar |
| line | #E2DDD6 | #3A3338 | 1px dividers/borders (no shadows) |
| lineStrong | #D6D0C8 | #4A4247 | chip + input border |
| ink | #1C1917 | #F3EFEA | text, selected chip, send button |
| muted | #5E5852 | #A89F98 | secondary text only |
| plum | #3B1E3F | #5A3460 | **only** where money is held (escrow panel, held balance) |
| plumSoft | #DCC9DE | #DCC9DE | text on plum |
| plumTrack | #8E7591 | #8E7591 | unfilled progress on plum |
| saffron | #F2B33D | #F2B33D | **one** primary action per screen, ink text #1C1914 |
| success | #1E7A46 | #4CC07F | completed |
| danger | #B3261E | #F07A6E | disputes, errors, unread badge |
| bubbleOut | #E9E4DC | #2C2629 | my chat bubble |

### Type
- **Piazzolla** (display): wordmark 24/700, screen titles 28/34/700, money amounts 40/44/600 with unit 22/400.
- **Golos Text** (everything else): body 16/24, price 17/22/700, small 13/18, label 14/500, tab 11/500. Weights 400/500/600/700 only. Numbers use `fontVariant: ['tabular-nums']`; soʻm amounts use thin-space grouping (`formatUzs`).

### Rules
- One saffron button per screen; its label says what happens ("Pulni oʻtkazish", never "Davom etish").
- Touch targets ≥ 48dp. Contrast ≥ 4.5:1.
- One icon set: stroke icons, 1.8 stroke, 24px (decided in 5.1).
- Photos lead listings; the price is the boldest text on a card.
- Never: gradients, glass/blur, emoji as icons, cards inside cards, coloured side stripes, numbered 01/02/03 steps, blue-purple colours, drop shadows for depth, centred-everything layouts, real-brand imitation.

### Motion (smooth, never showy)
- Library: `react-native-reanimated` (+ `react-native-gesture-handler`). Animate only `transform` and `opacity`.
- Durations: `fast 120ms` (press), `base 220ms` (enter/exit, tab changes), `slow 360ms` (panels, count-ups). Easing: `Easing.out(Easing.cubic)`; springs `{ damping: 18, stiffness: 220 }` for sheets.
- Press feedback: scale to 0.97 + light haptic (`expo-haptics`, native only).
- `useReducedMotion()` → every animation collapses to an instant change. Count-ups show the final number.
- Lists: items fade + rise 8px on first mount only, staggered 30ms, max 8 items. Never animate on re-render.
- Images: `expo-image` with 200ms fade-in over a `line`-coloured placeholder.

---

## Navigation and "what needs me" (the core IA change)

Problem today: unread state is a per-Header dot, each Header opens its own socket (three sockets), tabs have no badges, the trades list shows no unread counts, no last message and no "your turn" signal. Important things are hidden.

### InboxContext (one source of truth, built in 5.3)
`mobile/src/context/InboxContext.tsx`, mounted inside `ShopDataProvider` in `src/app/_layout.tsx`. Exposes `useInbox()`:
- `unreadNotifications: number`: seeded from `api.getNotifications(userId)` (`unreadCount`), +1 on socket `notification`.
- `unreadByTrade: Record<tradeId, number>`: seeded by grouping unread notifications with `type === 'NEW_MESSAGE'` by `linkId` (server creates one per chat message; endpoint returns the latest 40). +1 on socket `notification` that carries `tradeSessionId`.
- `markTradeSeen(tradeId)`: zero that trade locally and call `api.markNotificationsRead(userId, id)` for its unread NEW_MESSAGE ids. Called when the trade room opens and while it stays open.
- `awaitingMe: Trade[]`: derived from `useShopData().trades` using the server's `trade.banner` flags: `canDeposit` (buyer must pay), `canShip` (seller must ship), `canConfirmReceived && shippedAt` (buyer must confirm). Refresh trades on any `notification` carrying `tradeId`.
- `heldTotal: number`: sum of `agreedPrice` of my trades in `MONEY_IN_SAFE_HOLD` (for the wallet tab dot and the vault).
- **One socket** for the whole app (`io(SOCKET_URL, {auth:{token}})`, `join_user`), reconnect on token change, disconnect on logout. Header and any other component stop opening their own socket. ChatTradeModal keeps its own trade-room socket for now (it needs `join_trade`); fold it into the shared socket in 5.6 if simple.

### Where it shows up
| Signal | Where |
|---|---|
| Unread chat messages (sum of `unreadByTrade`) | Numeric badge on the **Savdolarim** tab; per-row count + bold last message in the inbox |
| Trades waiting for me (`awaitingMe.length`) | Saffron-outlined dot on Savdolarim when there are no unread messages; the **"Navbat sizda"** strip at the top of Home and of Savdolarim |
| Unread notifications | Count on the bell in the header (Home, Savdolarim, Profil), max "9+" |
| Money held (`heldTotal > 0`) | Small plum dot on **Hamyon** tab; plum layer in the vault |
| My listings | First item on Profil ("Mening e'lonlarim · N"), and a segment in Savdolarim |

Badge: danger fill, white 11/700 text, min 18×18, pops in with a 1→1.15→1 scale when the count goes up (no animation when it goes down).

### "Navbat sizda" strip (Home + Savdolarim)
A horizontally scrolling row of compact surface tiles (photo 40px, one-line verb, amount), only rendered when `awaitingMe` is non-empty. Each tile's verb is the action: "Toʻlov qiling", "Joʻnating", "Qabul qilganingizni tasdiqlang". Tapping opens the trade room scrolled to the panel. This is how a user never misses their turn.

### Tab bar
White surface, 1px top line, 5 tabs: Bosh sahifa / Savdolarim / Sotish / Hamyon / Profil, stroke icons from the board. Active = ink + 600 weight + icon stroke 2.0; inactive = muted. The active icon gets a short scale settle (0.9→1, 220ms). Sotish stays a normal tab (not a floating button) that opens AddProduct. Badges as above.

### Deep links and push
Keep `+native-intent.tsx`, `product/[id]`, `seller/[id]`, `trade/[id]`. Push tap (AppModalsContext:89) must call `markTradeSeen` when it opens a trade. Check web refresh on `/trade/<id>` still loads (Vercel SPA fallback).

---

## Creative ideas (where the app should feel alive)
These are assigned to sub-phases below; each must respect reduce-motion.
1. **The lock** (5.6): when money enters escrow the lock icon on the plum panel closes its shackle (path animation, 360ms) and the amount counts up from 0. When it is released, the shackle opens and the amount slides out toward the seller's name. This is the brand's one signature moment.
2. **Live countdown** (5.6): "Pul 3 kun 4 soatdan keyin oʻtadi" ticks every minute from `autoReleaseAt`; under an hour it shows minutes. The progress segment for the current stage fills slowly in real time (0→1 across the hold window).
3. **The vault** (5.8): wallet is two stacked layers: the paper "available" sheet on top and the plum "held" layer peeking out beneath it with its total. Tap the plum edge and it slides up, listing each held trade (photo, name, countdown). Money visibly lives in two places, exactly like the escrow model.
4. **Money count-up** (5.2 primitive): balances and held amounts tick to their new value in 360ms, tabular figures so digits never jump sideways.
5. **Ledger as a timeline** (5.8): grouped by day ("Bugun", "Kecha", date), each entry a sentence ("Malikaga 1 250 000 soʻm oʻtkazildi") with a +/− amount aligned right; plum dot for holds, green for incoming, ink for outgoing.
6. **Send animation** (5.6): your bubble rises from the input and settles; incoming bubbles fade in. System events ("Malika tovarni joʻnatdi") are centred small lines, not bubbles.
7. **Haptics** (native): light on press of the saffron button, success notification haptic on release/complete, warning haptic when opening a dispute.
8. **Skeletons, not spinners** (5.4+): `line`-coloured blocks shaped like the real content with a slow opacity pulse.
9. **Live preview while selling** (5.9): the listing card renders as you type, exactly as buyers will see it in the feed.
10. **Trust row** (5.5): seller name · N ta savdo · member since, with a small green check only when they have completed trades; no fake stars.
11. **Pull-to-refresh** (5.4, 5.7, 5.8): the native control tinted ink, plus the list items re-run their stagger once.

---

## Sub-phases

### 5.1 Foundation
- Read Expo SDK 58 docs for each package first, then `npx expo install react-native-reanimated react-native-gesture-handler expo-haptics expo-image @expo-google-fonts/golos-text @expo-google-fonts/piazzolla` (check reanimated's babel/worklets setup for SDK 58; never hand-edit android/ios). Note in the commit that a **new EAS dev build is required** for native.
- `src/app/_layout.tsx`: `useFonts` (Golos 400/500/600/700, Piazzolla 400/600/700) behind `expo-splash-screen` (`preventAutoHideAsync` → hide when loaded); wrap in `GestureHandlerRootView`.
- New `src/design/tokens.ts` (colours light/dark, type styles, spacing 4/8/12/16/20/24/32, radii 8/12/16/22/pill, motion), `src/design/useTheme.ts` (light only for now, dark wired in 5.14), `src/design/motion.ts` (durations, easings, `useReducedMotion` re-export).
- Compat: keep `src/theme.ts` exporting `THEME`, but remap its values to the new palette so untouched screens shift toward the new look without breaking (blue primary → ink, brand green → success, backgrounds → paper/surface). Remove it in 5.14.
- Icons: pick one stroke set. Preferred: `lucide-react-native` + `react-native-svg` (via `npx expo install react-native-svg`), matching the board's 1.8 stroke. If it doesn't fit SDK 58 cleanly, fall back to Ionicons `-outline` only. Add `src/design/Icon.tsx` wrapper so the set can be swapped later.
- Verify U+02BB (oʻ) renders in both fonts on web export.
- Commit: `feat(mobile): phase 5.1 design foundation (fonts, tokens, motion)`

### 5.2 Primitives (`src/components/ui`, rewrite in place, keep export names)
- `Text` (variants: title, amount, price, body, label, small, tab), `Button` (saffron primary / ink secondary / quiet / danger-link; press scale + haptic; loading state keeps width), `IconButton` (48dp), `Money` (count-up, unit at smaller size), `Chip` (40px, selected = ink), `Badge` (count + dot, pop animation), `Avatar` (initials fallback on `line`), `ListRow`, `Skeleton`, `Sheet` (bottom sheet with gesture dismiss; modal on web), `Toast` (top, 2.5s, one at a time, provider in root layout), `Input` (48px, lineStrong border, ink focus border), `EmptyState` (one line + one action, stroke illustration-free), `Divider`, `Screen` (paper bg + safe area).
- Add a hidden dev route `src/app/dev-ui.tsx` (only when `__DEV__`) showing every primitive in both states for visual checks.
- Hand-off from 5.1: import from `src/design` (`useTheme()`, `type`, `fonts`, `space`, `radii`, `motion`, `<Icon name>`; icon names are the `ICONS` keys in `src/design/Icon.tsx`). Each font weight is its own family (`fonts.bodySemiBold` etc.), so never set `fontWeight` next to them. No screen uses the new fonts yet; the primitives are where they first show up. `formatUzs` (thin-space grouping) doesn't exist on mobile yet, so add it to `src/utils/formatters.ts` for `Money`. `src/theme.ts` (`THEME`) is a remapped shim: don't use it in new code.
- Commit: `feat(mobile): phase 5.2 UI primitives with motion`

### 5.3 Navigation + InboxContext
- Build `InboxContext` exactly as in "Navigation and what needs me". Remove the socket and unread fetch from `Header.tsx`; Header becomes a slim component (wordmark or title, bell with count, optional right action).
- Rewrite `src/app/(tabs)/_layout.tsx` tab bar with the new icons and badges.
- Add the `ActionStrip` ("Navbat sizda") component and place it on Home and Savdolarim.
- TradesScreen: remove emoji from the filter chips (🛒 📦) now, full redesign in 5.7.
- Profil: put "Mening e'lonlarim · N" first.
- Check push-tap and deep links open trades and clear their unread count.
- Hand-off from 5.2:
  - Import primitives from the `src/components/ui` barrel: `Text`, `Button`, `IconButton`, `Badge` (count with a "9+" cap, or dot), `Money` (`sign` is a string prefix such as `"+ "`, not a boolean), `Chip`, `Avatar`, `ListRow`, `Skeleton`, `Sheet`, `useToast`, `Input`, `EmptyState`, `Divider`, `Screen`.
  - `/dev-ui` is a gallery of every primitive. It is on in `__DEV__` and on web, so it shows on Vercel. Add any new component (ActionStrip, tab badges) there for visual checks.
  - Current state:
    - `Header.tsx` opens its own `socket.io-client` socket (lines ~41-59: `getNotifications` seed, `join_user`, `notification`). Move this into InboxContext.
    - `ChatTradeModal` has the only other socket; leave it until 5.6.
    - The push-tap listener is in `AppModalsContext.tsx` (~line 89: `listenForTradeTaps(openTrade)`). Hook `markTradeSeen` into `openTrade` so it covers tab taps, push taps and `trade/[id]` deep links.
    - Providers in `src/app/_layout.tsx` nest as Auth > ShopData > AppModals. Put InboxProvider between ShopData and AppModals, because AppModals needs `markTradeSeen`.
  - Gotchas:
    - RN 0.88 has no `StyleSheet.absoluteFillObject`; use `absoluteFill`.
    - RNGH v3 uses hooks (`usePanGesture` + `<GestureDetector gesture>`), and its callbacks are worklets. Get back to JS with `scheduleOnRN` from `react-native-worklets`.
    - forwardRef to TextInput needs `React.ComponentRef<typeof TextInput>`.
- Commit: `feat(mobile): phase 5.3 inbox context, badges, action strip`

### 5.4 Home feed (`MarketplaceScreen`, `ProductCard`, `SearchBar`, `KingKongGrid`, `FilterModal` trigger)
- Match the Home board: wordmark + bell, 48px search, chip row (replace KingKongGrid icon grid with category chips), "Toshkentda yangi" heading + underlined city link (opens LocationPicker), 2-col photo grid (radius 12, price 17/700, title, "Name · N ta savdo").
- Header collapses: search sticks to the top on scroll, wordmark fades out.
- Skeleton grid on first load; image fade-in; pull-to-refresh; stagger on first mount.
- Favourite heart as a 48dp stroke icon over the photo corner (no filled red blobs).
- Hand-off from 5.3:
  - Already in place:
    - `<ActionStrip />` is the first child of the feed ScrollView in `MarketplaceScreen`. Keep it above the search and keep it out of the sticky header.
    - `Header` (`src/components/Header.tsx`) is the new wordmark + bell (bell badge = `unreadNotifications` from `useInbox()`), location, admin. Restyle or collapse it here rather than rewriting it.
  - `useInbox()` gives `{unreadMessagesTotal, unreadNotifications, awaitingMe, heldTotal, refreshInbox, markTradeSeen}`. InboxContext owns the only user socket (Header has none), so don't add another.
  - Tab bar: `TabIcon` (`src/components/TabIcon.tsx`) is reusable. Sell is a real tab whose `tabPress` calls `preventDefault()` + `openAddProduct()`. The tab label font comes from the `tabBarLabel` render function, because `tabBarLabelStyle` can't take per-state families.
  - Emoji are still in the TradesScreen list rows (5.7 replaces them). THEME is still used in MarketplaceScreen and screenStyles, so drop it here.
  - Editing gotcha: many files are CRLF. Do multi-line edits with a python script that uses `newline=''` and normalises line endings (inline heredocs mangled `'` once).
  - Starting map (checked 2026-12-03, so no need to re-explore):
    - `MarketplaceScreen.tsx` (~290 lines) is the only user of `SearchBar` (105), `KingKongGrid` (107) and `ProductCard` (254). It still uses `Ionicons`, `THEME`, and `styles` from `screenStyles.ts`.
    - Order in the feed ScrollView: ActionStrip > SearchBar > KingKongGrid > type chips (ALL/PHYSICAL/ONLINE) + Filter button (opens `FilterModal`) + sort cycle button > feed heading + "see all" > a 2-column masonry split by `idx % 2` > a load-more spinner.
    - Paging: `PRODUCTS_PAGE_SIZE` 30, `productsRequestId` drops stale responses, and `onScroll` loads more within 600px of the bottom. Keep all of this as is.
    - `screenStyles.ts` (958 lines) is shared with the Profile, Trades and Wallet screens. Move the Home styles into the screen, but delete a key only after grepping that no other screen uses it.
    - Category ids in `KingKongGrid` (lines 19-27) are server values: `All`, `Electronics`, `Phones & Tablets`, `Computers`, `Gaming & Digital Accounts`, `Online Only`, `Home & Appliances`, `Clothing & Accessories`, `Vehicles & Parts`. Labels are `t.cat*`. Reuse these ids in the new chip row, then delete `KingKongGrid`.
    - Use `EmptyState` (loading or empty) from the ui barrel. Replace it with a `Skeleton` grid for the first load.
- Commit: `feat(mobile): phase 5.4 home feed redesign`

### 5.5 Product detail + seller profile (`ProductDetailModal`, `SellerProfileModal`)
- Full-bleed swipeable gallery with a thin page indicator; price in Piazzolla? No: price stays Golos 700 (price rule), title 20/600.
- Trust row (idea 10), description, delivery methods as plain lines with icons.
- Sticky bottom bar: price on the left, saffron "Xavfsiz sotib olish" on the right; one line under it: "Pul sizga mahsulot kelguncha saqlanadi".
- Seller profile: avatar, name, stats line, their listings grid (reuse ProductCard).
- Commit: `feat(mobile): phase 5.5 product detail and seller`

**Hand-off from 5.4:**
- `ProductCard` (`src/components/ProductCard.tsx`) is the redesigned feed card: props `{product, onPress, isFavorite?, onToggleFavorite?}`. Reuse it as-is for the seller listings grid; the 2-column split (`idx % 2 === col`, gap `space.xl`) and the skeleton grid are in `MarketplaceScreen.renderGrid` (copy that pattern; no shared component yet).
- Favourite heart rule: 48dp hit area, 34px disc; saved = ink disc + onInk heart, unsaved = surface disc + hairline + ink stroke heart. No red. Use the same treatment on the detail gallery.
- `Skeleton` `height` now takes `DimensionValue`; for a square photo placeholder wrap it in a `View` with `aspectRatio: 1` and pass `height="100%"`.
- i18n keys added: `feedNew`, `cardSalesCount` ("{n} ta savdo", replace `{n}`), `cardSellerFallback`, `favAdd`, `favRemove`, `searchClear`. Reuse `cardSalesCount` for the seller stats line.
- Home header collapse = reanimated `scrollY` shared value outside an `Animated.ScrollView`; load-more is called via `scheduleOnRN` from the scroll worklet through a ref (avoids stale closures). Same trick works for a collapsing gallery header.
- `KingKongGrid` and the old Home keys in `screenStyles.ts` are deleted. `Header` still has an `onOpenLocationPicker` prop that Home no longer passes (the city link moved into the feed heading); leave it.

**Starting map (checked 2026-12-04, so no need to re-explore):**
- `src/components/ProductDetailModal.tsx` (737 lines; JSX at 108–380, styles at 383+). It uses the old `THEME`, Ionicons, RN `Image` and `TouchableOpacity`, and has no `useTranslation`. Almost every string is hardcoded and mixes uz and en ("Negotiable Price", "Handover Method", "Delivery Fee", "Product Description", "Call", "Email", Alert texts). It also has emoji (🛡️ 🚀 ⚡ 📍), an alertRed heart, `#64748B` / `#2563EB` and shadows. Rewrite it fully on `useTheme` + ui primitives and move every string to i18n.
  - Props `{product, visible, onClose, onStartTrade(product, agreedPrice), onOpenSellerProfile?(sellerId), onRequireAuth?}`. Keep them: `src/app/product/[id].tsx` (46 lines) wires them to AppModalsContext `startTrade` (then `router.replace('/trade/<id>')`), `openSeller` and `openAuth`. That route uses `getCachedProduct(id)` and falls back to `api.getProduct(id)`.
  - Current order: navbar (back, category title, heart) → one main image with an "i / n" badge plus a thumbnail strip (no swipe) → price + pricingType tag + title + condition / ONLINE pill → seller card (avatar, name, "Trusttag Verified" when isPhoneVerified, sales count; tap → onOpenSellerProfile) → delivery block (location region•district•city, deliveryScope, deliveryMethods joined, deliveryPayer) → description → bottom dock (Call / Email + "Chat & Xavfsiz Savdo" button, greyed when it's your own listing).
  - Logic to keep:
    - `handleStartTradeClick`: not logged in → onRequireAuth; own listing → alert. Otherwise it opens a nested price-confirm Modal (numeric TextInput prefilled with the price; `handleConfirmStartTrade` parses it and falls back to `product.price`), then calls `onStartTrade`. Restyle that sheet with tokens.
    - Call / Email use `Linking` with `product.seller.phoneNumber` / `email`. These are null unless the product has showPhone / showEmail; when null it shows a "hidden" alert. Keep them as quiet secondary IconButtons, or drop them in favour of the chat. Either way, no saffron.
    - Images fall back to an unsplash URL. Replace that with a Skeleton / plain surface block.
  - Favourites are local here: `api.getFavorites` on open plus `api.toggleFavorite`. Switch to `useShopData()` `{favoriteProductIds, toggleFavorite}` like MarketplaceScreen (`src/context/ShopDataContext.tsx:56`) so the heart stays in sync with the feed. Keep the onRequireAuth guard, because ShopData's toggle silently no-ops when logged out.
- Product fields (`src/types/index.ts:52`):
  - Core: `images[]`, `pricingType` FIXED|NEGOTIABLE|TRADE_SWAP, `productType` ONLINE|PHYSICAL, `condition` BRAND_NEW|LIKE_NEW|USED_GOOD|USED_FAIR|FOR_PARTS. i18n already has `conditionNew/LikeNew/UsedGood/Fair/Parts`.
  - Delivery: `deliveryScope` WHOLE_COUNTRY|CUSTOM|ONLINE_ONLY, `deliveryPayer` FREE_DELIVERY|BUYER_PAYS|NEGOTIABLE, and `deliveryMethods` (already-parsed string[]). Method ids come from AddProductModal: IN_PERSON_MEETUP, COURIER, POST_MAIL, ONLINE_DELIVERY.
  - `deliveryReach[]` with region/district/city `.name`; `itemRegion/itemDistrict/itemCity` `.name`.
  - `seller` comes from `GET /products/:id`: id, fullName, avatarUrl, phoneNumber?, email?, isPhoneVerified, successfulSalesCount, successfulBuysCount, unresolvedReportsCount, and **createdAt** (this is "member since"). Format the year with `formatUzbekDate`, or just `new Date().getFullYear()`.
- `src/components/SellerProfileModal.tsx` (258 lines; JSX at 1–170, styles after). It already uses `useTranslation` but still has `THEME`, Ionicons, an ActivityIndicator loader, a ⭐ star badge (`averageRating ?? 5.0`, which is fake: drop it per idea 10), a red reports stat, and listings as rows with an unsplash fallback.
  - Props `{sellerId, visible, onClose, onSelectProduct(product)}`. The route `src/app/seller/[id].tsx` (20 lines) passes `openProduct`. The listing tap calls `onClose()` and then `onSelectProduct`.
  - Data comes from `api.getUserProfile(id)` → `GET /users/:id` (`server/src/routes/users.ts:48`). It returns id, fullName, avatarUrl, isPhoneVerified, isEmailVerified, successful{Sales,Buys}Count, unresolvedReportsCount, createdAt, averageRating, reviewsReceived[] (author, rating, comment, createdAt) and productsListed[] (AVAILABLE only, take 20, images/deliveryMethods parsed, seller nested). That is enough for ProductCard as-is.
  - Existing keys: `sellerProfile`, `spNotFound`, `spVerified`, `spSales`, `spBuys`, `spReports`, `spActiveListings` ({n}), `spNoListings`, `spReviews` ({n}), `spNoReviews`, `spAnonymous`.
  - Reviews: keep them as plain quiet rows, with the rating as a number or a small ink mark, never ⭐.
- No i18n keys exist yet for the detail screen. You'll need, for example:
  - Buy flow: buy CTA "Xavfsiz sotib olish", the hold note "Pul sizga mahsulot kelguncha saqlanadi", own-listing text, price-confirm sheet title/desc/cancel/confirm.
  - Content: pricing types, section labels (description, delivery), deliveryScope / payer / method labels.
  - Seller: member since "{y} yildan beri", call/email hidden messages.
  - Add all of them in uz/ru/en.
- Use `Money` for the price in the sticky bar. The bar is the only saffron button on the screen; the heart follows the 5.4 rule. For gallery paging, a horizontal `ScrollView pagingEnabled` + `onMomentumScrollEnd` is enough (it works on web); use expo-image.

**Hand-off from 5.5:**
- `ProductDetailModal` and `SellerProfileModal` are fully rewritten on `useTheme` + ui primitives (no THEME, Ionicons, emoji or shadows left). Props and the route wrappers (`src/app/product/[id].tsx`, `src/app/seller/[id].tsx`) are unchanged.
- The buy flow is unchanged: the saffron "Xavfsiz sotib olish" bar opens a price-confirm `Sheet`, which calls `onStartTrade(product, agreedPrice)` → AppModalsContext `startTrade` → `router.replace('/trade/<id>')`. That is the entry point into the 5.6 trade room.
- Favourites on the detail screen and the seller grid use `useShopData()` `{favoriteProductIds, toggleFavorite}`, so the heart is in sync with the feed. Toggle is passed only when logged in (ShopData no-ops otherwise).
- The hero price is a `Text` with `fonts.bodyBold` (Golos 700), not `Money` (Money uses the display font). `Money` is used only in the sticky bar.
- The seller listings grid reuses `ProductCard` with the 2-column `idx % 2 === col` split; reviews are quiet rows (star icon in ink + `pdRating`), and the fake `averageRating ?? 5.0` badge is gone.
- i18n: 32 `pd*` keys added after `spAnonymous` in uz/ru/en (buy CTA, hold note, price sheet, scope/payer/method labels, member-since `{y}`, reports `{n}`, rating `{n}`, hidden-contact alerts). The condition key is `conditionFair`, not `conditionUsedFair`.
- `usePress` returns `{onPressIn, onPressOut, animatedStyle}`: wrap the pressable content in `Animated.View style={animatedStyle}` (there is no `.style`).

### 5.6 Trade room (`ChatTradeModal`, `src/app/trade/[id].tsx`)
- Match the Trade board: top bar (back, thumb, title, "Sotuvchi: X · N ta savdo", more), plum panel with lock, amount, 3-segment track, "Navbat sizda…" sentence that changes by role/stage, one saffron action, red "Muammo bormi? Nizo ochish" link.
- Panel states: NEGOTIATING (paper, not plum: no money held yet; saffron "Pulni saqlovga qoʻyish" for buyer), MONEY_IN_SAFE_HOLD (plum), COMPLETED (success line + amount, no plum), CANCELLED (muted), UNDER_INVESTIGATION (danger outline, admin note).
- Ideas 1, 2, 6, 7. Panel collapses to a one-line plum bar when the user scrolls the chat up.
- Call `markTradeSeen` on open and on each incoming message while open.
- Commit: `feat(mobile): phase 5.6 trade room redesign`

**Starting map (checked 2026-12-04, so no need to re-explore):**
- Route `src/app/trade/[id].tsx` (45 lines): gets `id`; when signed out → `closeModalRoute(); openAuth()`; calls `markTradeSeen(id)` on mount; renders `<ChatTradeModal tradeId visible onClose={markTradeSeen + closeModalRoute + fetchUserTrades + fetchMyProducts} onOpenReport={openReport}/>` (no `refreshTrigger`). It is also the push deep-link target `trusttag://trade/<id>`. Keep the props stable.
- `src/components/ChatTradeModal.tsx` (~880 lines, all legacy THEME + Ionicons, styles 603–880): imports 1–25; props 27–33 `{tradeId, visible, refreshTrigger?, onClose, onOpenReport(id)}`; state 42–73 (trade, messages, inputText, isLoading, isActionLoading, editPriceVisible, newPriceInput, confirmConfig `{visible,title,message,confirmText,type,onConfirm}`, reviewModalVisible, paymentModalVisible, socketRef, scrollViewRef).
- Data: `loadTradeData` (76–87) = `api.getTrade(tradeId, currentUser?.id)` → setTrade + setMessages(chatMessages). Own socket effect (89–120): `join_trade`; `new_message` de-dupes by id, appends, scrolls; `trade_status_updated`/`trade_status_changed` → reload + `refreshCurrentUser`; cleanup `leave_trade`. It needs `join_trade`, so keep a trade-room socket (fold into InboxContext only if simple).
- Send (122–129) is socket-only (`send_message`), no optimistic bubble and no REST endpoint. For the send animation (idea 6), add a temp local bubble and replace it when the echo `new_message` arrives (match by sender + text), or just animate the echoed one.
- Handlers, each behind a ConfirmModal with hardcoded en/uz copy and `Alert('Xatolik')` errors: deposit (132) opens PaymentModal; received (138) `api.receiveTrade(id, buyerId)` then opens ReviewModal after `setTimeout 600`; withdraw (164) `api.withdrawTrade`; ship (188) `api.shipTrade(id, sellerId)`; update price (210) `api.updateTradePrice(id, price)`; cancel (229) `api.cancelTrade(id)`. All in `src/api/client.ts` 259–297. Derived (251–253): isBuyer, isSeller, otherPartyName.
- Status → actions (367–451, checks raw `status`, not banner flags): NEGOTIATING — buyer: deposit "{price} Xavfsiz hisobga"; seller: wait box; both: "Narx" + "Bekor" pills in the product strip. MONEY_IN_SAFE_HOLD — buyer: "Mahsulotni oldim", plus "Pulni qaytarib olish" only while `!shippedAt`; seller: held-money box (copy depends on shippedAt) plus "Joʻnatdim" while `!shippedAt`. COMPLETED + buyer + `!trade.review`: review button. Auto-release line (357–364) when held && shippedAt && autoReleaseAt uses `t.tradeAutoReleaseAt {date}` → becomes the live countdown (idea 2).
- Server banner (`trade.banner`, `TradeBannerInfo` in `src/types/index.ts` ~92): `stage, color (gray|green|blue|yellow|red), badgeBg, badgeText, title, message, canDeposit, canConfirmReceived, canWithdraw, canReport, canShip?`. Its title/message come from the server (`server/src/routes/trades.ts` getTradeBannerInfo, hex colours) — do not use badgeBg/colour hex; map `stage`/status to our own tokens + i18n copy. Server is not touched.
- Messages (454–509): `msg.isSystemEvent` → centred system line (already the idea-6 shape); else a bubble with an Unsplash-fallback avatar → use `Avatar name uri`. Product strip (320–354) also has an Unsplash fallback → use the expo-image + placeholder pattern from ProductCard.
- Modals: ConfirmModal (532–540, legacy, also used by AdminDisputeModal/WalletModal — do not delete) → replace in the trade room with a `Sheet` confirm. Edit-price RN Modal (567–596) → `Sheet` + `Input` numeric. Keep ReviewModal (`visible, tradeSessionId, targetUserId, targetUserName, onClose, onReviewSubmitted`) and PaymentModal (`visible, amount, tradeSessionId, onClose, onPaymentSuccess`) as-is; 5.9 restyles PaymentModal.
- Held panel: `Money` (`src/components/ui/Money.tsx`) has `tone="plum"` and `animate` (count-up on change), so idea 1 = Money animate + a lock icon whose shackle animates (transform only). `Sheet` props: `visible, onClose, title, dismissible, contentStyle`.
- Unread gap: InboxContext only listens to `notification` and bumps `unreadByTrade`; messages that arrive while the room is open still bump the badge. Call `markTradeSeen(tradeId)` from the room on `new_message` (via `useInbox`), not only on close.
- i18n: the only trade keys today are `tradeSwap`, `tradeStartFailed`, `tradeAutoReleaseAt` (uz ~192, ru ~459, en ~726). Everything else in the room is hardcoded (header role line "You are the Customer (Buyer)/Seller/Spectator", "Report", "Connecting to Safe Trade...", input placeholder, all confirm titles/messages, "Kelishilgan narx", edit-price title/placeholder/buttons, wait/safe boxes, button labels, error alerts). Add `tr*` keys in uz/ru/en.

**Hand-off from 5.6:**
- `ChatTradeModal` is fully rewritten (~960 lines) on `useTheme` + ui primitives; props and `src/app/trade/[id].tsx` are unchanged. ConfirmModal is no longer used here (still used by AdminDisputeModal/WalletModal); confirms, the price editor and the more menu are `Sheet`s. Errors show inline in the panel (Alert does nothing on web).
- New tokens: palette `onPlum` (text/icons on plum), `Text` tones `onPlum` + `plumSoft`, `Money` tone `onPlum`. Use these for any plum surface (5.8 vault).
- "Whose turn" rule (reuse for the 5.7 **Navbat sizda** section): NEGOTIATING → buyer (deposit); MONEY_IN_SAFE_HOLD && !shippedAt → seller (ship); MONEY_IN_SAFE_HOLD && shippedAt → buyer (confirm received). Everything else is nobody's turn. Copy: `trTurnBuyerWait/BuyerCheck/SellerShip/SellerWait`.
- Stage words for inbox rows can reuse `trNegTitle`, `trCollapsedHeld` ("Pul seyfda"), `trStepShipped`, `trDoneTitle`, `trCancelledTitle`, `trDisputeTitle` (all uz/ru/en). Role line keys: `trSellerLine`/`trBuyerLine` ({name}, {n}).
- Auto-release window: server gives ONLINE goods 1 day, others 5 (`server/src/routes/trades.ts` ship). `trConfirmShipDesc` takes `{n}`; the room computes it from `product.productType`. The live countdown (`trCountdown {time}` + `trDays/Hours/Minutes`) ticks every 60s.
- The room calls `markTradeSeen` on open, on every `new_message` and on close, so inbox badges for the open trade stay at 0. Its own socket (`join_trade`) is kept; InboxContext was not changed.
- Initial messages do not animate; only messages that arrive after open (tracked in a `knownAtOpen` set) fade/slide in. There is no optimistic bubble: the echoed `new_message` is animated.
- i18n: 53 `tr*` keys added right after `tradeAutoReleaseAt` in uz/ru/en.

### 5.7 Savdolarim inbox (`TradesScreen`)
- Title "Savdolarim" (Piazzolla 28) + bell. Segments: "Xabarlar" / "Mening e'lonlarim".
- Xabarlar: ActionStrip at top, then sections **Navbat sizda** / **Faol** / **Yakunlangan** (collapsed by default). Row: product photo 56, other person's name + role word (sotuvchi/xaridor), last message (from `chatMessages[0]`, bold if unread), time, unread count badge, stage word in plum/green/red text.
- Mening e'lonlarim: list with status (Sotuvda / Savdoda / Sotildi), views if available, quick edit.
- Swipe is not needed; keep it tap-only.
- Commit: `feat(mobile): phase 5.7 trades inbox`
- **Starting map (checked 2026-12-04, so no need to re-explore):**
  - Route: `src/app/(tabs)/my-trades.tsx` only re-exports `TradesScreen`. `src/screens/TradesScreen.tsx` (445 lines) is all legacy: RN `Text`/`SafeAreaView`/`TouchableOpacity`/`Image`, `Ionicons`, `THEME`, `formatPrice`, emoji, `styles` from `./screenStyles`. Rewrite it whole on the ui primitives + `useTheme`. `screenStyles.ts` (857 lines) is shared with ProfileScreen and WalletScreen: only stop importing it here; do not delete styles.
  - Segment is the URL param `view` (`'products'` → e'lonlarim, else xabarlar), set with `router.setParams`. Keep it: ProfileScreen:200 links with `view: 'products'`, ProfileScreen:233 with `view: 'chats'`. `chatFilter` ALL/BUYING/SELLING chips (from line ~120) are dropped; the sections replace them.
  - Data: `useShopData()` → `userTrades, isLoadingTrades, fetchUserTrades, myProducts, isLoadingMyProducts, fetchMyProducts` (ShopDataContext lines 18–24); `useFocusEffect` refetches both. Keep pull-to-refresh on both lists.
  - Trade list item (server `GET /trades/user/:userId`, trades.ts:265–302): `product` (images parsed), `buyer`/`seller` `{id, fullName, avatarUrl, phoneNumber}` only (no success counts, no review), `chatMessages` desc take 1, so `chatMessages[0]` is the LAST message (`messageText`, `isSystemEvent`, `createdAt`; no sender include). Ordered by `updatedAt` desc. `banner` = server banner flags. Types in `src/types/index.ts` (TradeSession 121, Product 52; Product.status `AVAILABLE | RESERVED_IN_TRADE | SOLD | ARCHIVED`).
  - Inbox: `useInbox()` → `awaitingMe: {trade, action:'pay'|'ship'|'confirm'}[]`, `unreadByTrade[tradeId]` (from NEW_MESSAGE notifications grouped by `linkId`), `markTradeSeen`. The trade route (`src/app/trade/[id].tsx`) already marks seen on open and close, so the list only reads `unreadByTrade`. Fix the stale comment in InboxContext ("ChatTradeModal keeps its own trade-room socket until 5.6").
  - Sections: **Navbat sizda** = ids in `awaitingMe`; **Yakunlangan** = COMPLETED | CANCELLED_WITHDRAWN (collapsed by default, header row shows the count); **Faol** = the rest. Decision: do NOT also render `<ActionStrip />` here, because its title is the same "Navbat sizda" (`actionStripTitle`), so it would duplicate the section. ActionStrip stays on Home.
  - Stage word (text only, no pill): NEGOTIATING `trNegTitle` (muted), MONEY_IN_SAFE_HOLD `trCollapsedHeld` (plum; `trStepShipped` if `shippedAt`), COMPLETED `trDoneTitle` (success), CANCELLED_WITHDRAWN `trCancelledTitle` (muted), UNDER_INVESTIGATION `trDisputeTitle` (danger). Text tones available: ink, muted, plum, success, danger, onInk, onSaffron, onPlum, plumSoft.
  - Row: product photo 56 (expo-image, like ActionStrip Tile), partner name + role word (new keys: sotuvchi/xaridor), last message (bold `bodyStrong` if `unreadByTrade[id] > 0`; system events / no message → fall back to the stage text), time (today → HH:MM as in ChatTradeModal:71, else a short date; there is no shared time helper in `utils`), `Badge count` for unread. Tap → `openTrade(id)`.
  - Title: `Header` (components/Header.tsx, 115 lines) already has title + bell + unread Badge, but `title` renders `variant="heading"` (18). The plan wants Piazzolla 28 = Text `variant="title"` (tokens.ts:93). Add an optional `large` prop to Header, or render the wordmark Header plus a `title` Text below. Keep `onOpenAdmin/onOpenNotifications/onOpenAuth`.
  - Mening e'lonlarim: today it is product cards with the chats nested under each. New design: flat list; row = photo, title, `Money`, status word (new keys: Sotuvda=AVAILABLE, Savdoda=RESERVED_IN_TRADE, Sotildi=SOLD; ARCHIVED → hide or muted "Arxivda"), count of trades for the product (`userTrades.filter(t => t.productId === p.id)`), and the existing `tsReadyToShip` hint when one of them has `banner.canShip`. Tap → `openProduct(p)`. "New listing" button `tsNewListing` → `openAddProduct()` (the screen's one saffron action).
  - **No views**: Product has no views/viewCount field in the schema and the server is frozen in phase 5. Skip it.
  - **Quick edit is unwired**: AddProductModal already supports `editingProduct?: Product` (lines 26/33, prefill at 99+, save `api.updateProduct` at 232), but `AppModalsContext.openAddProduct` takes no args (line 62) and the `<AddProductModal>` at line 138 passes none. Change it to `openAddProduct(product?: Product)` with `editingProduct` state cleared on close, and pass it. Pitfall: callers that write `onAction={openAddProduct}` / `onPress={openAddProduct}` would pass the press event as the product, so wrap them as `() => openAddProduct()` (TradesScreen, ProfileScreen, sell tab). Edit is allowed only for AVAILABLE (server PUT rules unchecked: grep `router.put('/:id'` in server/src/routes/products.ts before relying on more). Existing key `editProduct` = "Tahrirlash".
  - Hardcoded strings to remove: the uz subtitles under the title row, `t.allChats || 'All Chats'` / `t.myProductsAndChats || ...` fallbacks, 'Foydalanuvchi', 'Kelishuv boshlandi', '🛒 Siz Xaridorsiz' / '📦 Siz Sotuvchisiz', 'Faol'/'Savdoda'/'Sotildi' (line ~339), '📁'/'🌐 Onlayn'/'📦 Jismoniy', 'ta xaridor', 'Xaridor', 'Chatni ochish'. Reusable keys: `navTrades` (Savdolarim), `noChatsYet`, `noChatsSub`, `goToMarket`, `noProductsListed`, `noProductsSub`, `tsNewListing`, `tsReadyToShip`, `editProduct`. The `allChats`/`myProductsAndChats`/`chatsForThisProduct`/`noChatsForProduct` keys become unused: delete them in uz/ru/en if nothing else greps them.
  - Empty states: `EmptyState` (icon chat/package) as today; loading → `Skeleton` rows instead of `EmptyState loading`.

**Hand-off from 5.7:**
- `TradesScreen` is fully rewritten as one `FlatList` of section-header / trade / product rows keyed by `?view=chats|products` (`router.setParams`). ProfileScreen links into both views unchanged. `screenStyles.ts` is no longer imported here (still used by Profile/Wallet).
- Title: `Header` with no title (wordmark + bell), then a `Text variant="title"` heading in the list header. Header itself was not changed; reuse this pattern for 5.8 if a big title is wanted.
- Sections: Navbat sizda (ids in `awaitingMe`), Faol, Yakunlangan (collapsed by default, count in the header, `accessibilityState.expanded`). `<ActionStrip />` is NOT on this screen (duplicate title); it stays on Home.
- Row helpers live inside TradesScreen: `stageOf(trade)`, `productStatusOf(product)`, `lastActivity(trade)`, `formatWhen(iso, lang)` (today → HH:MM, else day + short month). Move them to `utils` if 5.8+ needs them.
- `AppModalsContext.openAddProduct(product?)` now opens AddProductModal in edit mode. Callers must wrap it as `() => openAddProduct()` so a press event is not passed as the product. Edit is offered only for AVAILABLE products (server PUT has no status guard).
- i18n: removed `allChats`, `myProductsAndChats`, `chatsForThisProduct`, `noChatsForProduct`; added `tsChats`, `tsRoleSeller/Buyer`, `tsSectionActive/Done`, `tsStatusAvailable/Reserved/Sold/Archived`, `tsTradeCount {n}` (uz/ru/en). No product views (no field in the schema).

### 5.8 Wallet (`WalletScreen`, `WalletModal`, PaymentModal entry points)
- Ideas 3, 4, 5. Available balance in Piazzolla 40 with count-up; held layer in plum; frozen (disputes) as a muted line if non-zero.
- Actions: "Hisobni toʻldirish" (saffron, only if sandbox top-up allowed, else hidden) and "Kartaga yechish" (secondary) open Sheets. Keep all existing validation and error codes (BELOW_MINIMUM, INVALID_CARD, TOPUP_DISABLED, TOPUP_LIMIT) mapped to i18n strings.
- Replace "Transaction Ledger History" hardcoded English with i18n.
**Starting map (checked 2026-12-06, so no need to re-explore):**
- Files: `src/app/(tabs)/wallet.tsx` (3 lines, re-exports) → `src/screens/WalletScreen.tsx` (108 lines, all legacy: SafeAreaView, RN Text, TouchableOpacity, Ionicons, THEME, `styles` from `./screenStyles`; screenStyles is shared, so stop importing it but don't delete it). Its balances come from `currentUser.wallet` and every button just calls `openWallet()`.
- `src/components/WalletModal.tsx` (616 lines, legacy) is mounted at `AppModalsContext.tsx:163` (no `onRequireAuth` passed); `openWallet` is at :63 and is called by ProfileScreen:242 and WalletScreen. **Decision:** build the vault on WalletScreen (the tab) from new components in `src/components/wallet/` (VaultCard, HeldTradesList, LedgerTimeline, WithdrawSheet, TopupSheet). Rewrite WalletModal as a thin `Sheet`/WebModalFrame wrapper that renders the same components, so Profile's entry keeps working.
- Data: `api.getWallet(userId)` (client.ts:318) returns `{wallet, buyerLockedTotal, sellerIncomingTotal, transactions}`. `transactions` is the last 50 ledger entries, newest first, each with `isCredit` (dest is me), `txType`, `amount`, `notes`, `createdAt`, `tradeSessionId`, and `externalTxId` (masked `**** 1234` for CASH_OUT_REQUEST). There are no counterpart names, so timeline sentences come from txType (i18n per type), not from notes (notes are English server text).
- Held list for the plum layer (idea 3): `userTrades` from `useShopData` filtered to `status === 'MONEY_IN_SAFE_HOLD'`, buyer side (`buyerId === me`) as "held by me" and seller side as "incoming". The totals match the server's `buyerLockedTotal` / `sellerIncomingTotal`. Row: product photo (expo-image), title, Money, countdown from `autoReleaseAt`. The countdown formatter is inline at `ChatTradeModal.tsx:303-318` (keys `trCountdown`, `trDays/Hours/Minutes`, `trReleasingSoon`); move it to `src/utils/countdown.ts` and reuse it in both places. Tap a row → open the trade (same route TradesScreen uses).
- Top-up gating: `GET /api/payments/methods` (no auth) returns `{wallet, payme, click, sandboxTopup}`. The client has **no** call for it yet: add `api.getPaymentMethods()` to client.ts. Show "Hisobni toʻldirish" only when `sandboxTopup || payme || click`. Top-up keeps going through `<PaymentModal amount onClose onPaymentSuccess>` (it calls `api.topupWallet`, line 80), with the amount picked in the TopupSheet. PaymentModal itself is unchanged until 5.13.
- Server errors (read-only, don't change the server): topup 403 `TOPUP_DISABLED`, 400 `TOPUP_LIMIT` (over `SANDBOX_TOPUP_MAX`). withdraw-bank 400 `BELOW_MINIMUM` (10 000 UZS), 400 `INVALID_CARD` (16 digits), and `INSUFFICIENT_FUNDS`. The existing mapping is in WalletModal `handleWithdrawBank` (lines 66–96): `wdInvalidAmount`, `wdInvalidCard`, `wdBelowMinimum {amount}`, `payInsufficient`, `wdSuccess {amount}{last4}`, `wdErrorTitle`, `wdErrorGeneric`. It uses Alert, which does nothing on web: show errors inline in the sheet and success as a Toast. PaymentModal already maps TOPUP_DISABLED / TOPUP_LIMIT (its `switch` at line 54), so no new keys are needed for those.
- Hardcoded strings in WalletModal to replace with uz/ru/en keys: "Markaziy Hamyon & Balans", "Hamyondan foydalanish uchun kiring", "Tizimga Kirish", "Available Balance", "TrustTag Central Bank Safe-Hold…", "Add Money", "Withdraw to Bank", "Safe Hold", "🛒 … in trades you are buying", "Active trades", "Frozen", "Locked during Admin reports", "Transaction Ledger History", "No transaction records yet.", `txType.replace(/_/g,' ')`, "Safe Trade operation", `toLocaleString()`, plus the top-up/withdraw dialog texts ("Hamyonni To'ldirish", "Summa…", "Karta raqami (8600... yoki 9860...)", "Bekor qilish", "To'lov Usulini Tanlash", "Kartaga Pul Chiqarish", "Kartaga Yuborish"). Existing `ws*` keys (i18n uz :138-148, ru :464-474, en :790+) and `wd*` keys (uz :182-187) can be reworded and reused. Fix the old uz apostrophes to U+02BB.
- Primitives ready: `Money` has `size hero|md|sm`, tones incl. `plum`/`onPlum`, `animate` (count-up via motion.duration.slow, tabular-nums, respects reduced motion). `Sheet {visible, onClose, title, dismissible, contentStyle}`. `Input`, `Toast`, `ListRow`, `EmptyState`, `Skeleton` and `Badge` exist in `components/ui`. Hero = available balance (Piazzolla 40 via Money hero); frozen shows only when > 0, as a muted line.
- Ledger timeline (idea 5): group by day (Bugun / Kecha / `d MMM`), reusing or moving `formatWhen` from TradesScreen into utils. Dot colour: plum for ESCROW_LOCK and DISPUTE_FREEZE, success for credits, ink for debits. Amount is right-aligned with a `+`/`−` sign. One i18n sentence per txType (DEPOSIT_TOPUP, ESCROW_LOCK, ESCROW_RELEASE_PAYOUT, ESCROW_REFUND_WITHDRAWAL, CASH_OUT_REQUEST with the masked card, WELCOME_BONUS, DISPUTE_*), with a generic fallback.
- Pull-to-refresh: `RefreshControl` (tint ink) as in TradesScreen. On refresh run `loadWallet()` + `refreshCurrentUser()` + `fetchUserTrades()`. Signed-out: EmptyState with a saffron button calling `openAuth`. Title pattern: Header with no title, then `Text variant="title"` in the body.
- Commit: `feat(mobile): phase 5.8 wallet vault`

**Hand-off from 5.8:**
- `WalletScreen` is fully rewritten (no `screenStyles`): `Header` with no title + `Text variant="title"`, ScrollView (maxWidth 640) with `RefreshControl`, signed-out / skeleton / load-error EmptyStates, then `VaultCard` and a day-grouped `LedgerTimeline`. Refetch on focus (`useFocusEffect`) and on pull (wallet + current user + trades).
- New components in `src/components/wallet/`: `VaultCard` (balance count-up, plum held layer that expands into `HeldTradesList`, muted frozen line, actions), `HeldTradesList`, `LedgerTimeline`, `WithdrawSheet`, `TopupSheet`. The held total is `buyerLockedTotal + sellerIncomingTotal`; held rows come from `userTrades` in `MONEY_IN_SAFE_HOLD` and open the trade room via `openTrade`. The ledger never shows `notes`.
- Shared helpers extracted: `utils/time.ts` (`formatWhen`, `formatClock`, `dayKey`, `dayLabel`) and `utils/countdown.ts` (`formatTimeLeft`); ChatTradeModal and TradesScreen now import them. Reuse them in later sub-phases.
- `api.getPaymentMethods()` added to client.ts. Top-up is shown only if `sandboxTopup || payme || click`; TopupSheet hands the amount to the existing `PaymentModal`.
- Deviation: `WalletModal.tsx` is deleted and `AppModalsContext.openWallet` now does `router.navigate('/wallet')` (ProfileScreen still calls it).
- i18n: removed all `ws*` keys and `wdErrorTitle`; added 40 `wl*` keys (uz/ru/en). `Money` has no `plumSoft` tone, so use `onPlum` on plum surfaces.
- Left for 5.13: `PaymentModal` still uses `Alert.alert` for success/errors (no-op on web). Left for 5.14: dead `openWallet*` styles in `screenStyles.ts`.

### 5.9 Sell flow (`AddProductModal`, sell tab)
- Photo-first: step one is the photo picker (big tap area, reorder by long-press if cheap), then title/price/category/description/delivery on one scrolling form with a sticky live preview card (idea 9) on wide screens and a "Koʻrinishi" toggle on phones.
- No numbered steps; progress is implied by the saffron button label ("Rasmlarni qoʻshish" → "E'lonni joylash").
- Commit: `feat(mobile): phase 5.9 sell flow`

**Hand-off from 5.9:**
- `AddProductModal` is fully rewritten (same props, so `AppModalsContext` is unchanged). Photo-first: a big drop zone, then a cover image + thumb strip. Tapping a thumb makes it the cover (the cheap reorder; no long-press drag). An × removes; capped at 8 (`MAX_PHOTOS`). Then a single scrolling form: kind chips, title, price (grouped digits) + pricing chips, category, condition (physical only), description, location ListRows → `Sheet` pickers, methods, reach, payer, and contact switches.
- Live preview (idea 9) reuses `ProductCard` with a draft product. On web ≥960 px it is a sticky 280 px column beside the form (maxWidth 560); below that a quiet "Koʻrinishi" header toggle swaps the form for the preview.
- The saffron footer button carries progress: "Rasmlarni qoʻshish" (opens the picker) until there is a photo, then "E'lonni joylash" / "Saqlash". Validation is inline after the first attempt + a toast; save errors are inline + a toast. No `Alert` is left in this modal.
- Location ids are nullable with effective fallbacks, so loading regions never resets the form. The payload logic (deliveryScope ONLINE_ONLY / CUSTOM / WHOLE_COUNTRY, customReach, item*Id) is unchanged.
- i18n: added 49 `sp*` keys (uz/ru/en) next to the `wl*` block. The existing seller-profile `sp*` keys (spNotFound…spAnonymous) are a different set; do not confuse them. The old modal had hardcoded uz Alert strings, so no keys were orphaned.
- The sell tab route is still a null placeholder whose tab button opens the modal (unchanged).

### 5.10 Profile + my listings (`ProfileScreen`, `EditProfileModal` entry)
- Header: avatar, name (Piazzolla 28), "N ta savdo · aʼzo 2026-dan", edit icon.
- List rows (not cards): Mening e'lonlarim · N, Savdolarim, Hamyon, Bildirishnomalar · count, Til, Joylashuv, Yordam, Admin (if admin), Chiqish (danger text at the bottom).
**Starting map (checked 2026-12-06, so no need to re-explore):**
- Route `src/app/(tabs)/profile.tsx` only re-exports `ProfileScreen` from `src/screens/ProfileScreen.tsx` (302 lines, old THEME/Ionicons/`styles` from screenStyles). Rewrite it on `Screen` + `Header` (no title prop; `Text variant="title"` in the body, like WalletScreen:105) + `Avatar`/`ListRow`/`Divider`/`Text`/`Button`/`Skeleton`/`useToast` from `components/ui`.
- Data: `useAuth()` returns `{currentUser, logout}`. `useShopData()` returns `{userProfileData, fetchUserProfile, myProducts, fetchMyProducts, favoriteProducts, fetchFavorites}`; all three fetches run in a `useFocusEffect`. `userProfileData` = `GET /users/:id` (`api.getUserProfile`), which includes `createdAt` (use it for "aʼzo 2026-dan"; it is **not** on the `User` type), `successfulSalesCount/BuysCount`, `averageRating`, `reviewsReceived[]`. N ta savdo = sales + buys.
- Badge counts: `useInbox()` returns `unreadNotifications` (Bildirishnomalar row) and `unreadMessagesTotal`. Location: `useLocation()` from `context/LocationContext` returns `displayLocationName` (row subtitle) → `openLocationPicker()`. Language: `useTranslation()` returns `{lang, setLang, t}`; old code had an inline uz/ru/en picker with flag emoji (remove the emoji). Use 3 `Chip`s in the row, or a small Sheet.
- Row targets: Mening eʼlonlarim · `myProducts.length` → `router.navigate({pathname:'/my-trades', params:{view:'products'}})` (the TradesScreen products view exists since 5.7). Savdolarim → `/my-trades`. Hamyon → `openWallet()` (= `router.navigate('/wallet')`). Bildirishnomalar → `openNotifications()`. Admin → `openAdmin()` only if `currentUser.isAdmin`. Edit icon → `openEditProfile()` (EditProfileModal itself is restyled in 5.12, so leave it). Yordam: there is no help screen or link yet; make it open `https://t.me/<bot>` via `Linking`, or a Sheet with an email. Pick one and keep it simple.
- Old rows to drop or move: psSwitchAccount ("Yangi akkaunt" → openAuth; drop it, logout covers it), addProduct (the sell tab covers it), favorites "My Saved Watchlist" and "Verified Trade Reviews" (hardcoded English; reviews can be one row `averageRating ★ · N` or be dropped), trust counters (fold into the subtitle line), brand footer (keep a quiet `psVersion` line).
- Delete account (Play Store requirement, keep it): lines 248-279 use `Alert`/`window.confirm` with hardcoded uz strings. Replace them with a confirm `Sheet` + Toast and add i18n keys. `api.deleteAccount()` then `logout()`. Put it as a quiet danger row under Chiqish (`ListRow destructive`).
- Guest state (lines 44-62): hardcoded `Trust`/`tag` colored text + logo-mark.png. Use EmptyState-like copy with `psGuestSubtitle` + one saffron `psLoginRegister` → `openAuth()`.
- i18n: reuse `profileMyListings`, `tsChats`/`tabWallet`, `hdrNotifications`, `hdrLocation`, `hdrAdmin`, `chooseLanguage`, `logout`, `deleteAccount`, `editProfile`, `psGuest*`, `psVersion`. Prefix `pf` is free for new keys (e.g. pfTradesSince, pfHelp, pfDeleteConfirmTitle/Body, pfDeleted). `sp*` = sell + seller profile, don't reuse. Insert with a python script (utf-8, newline='') after a known key in uz/ru/en; check it with grep.
- Icons available (`design/Icon.tsx`): package, inbox, wallet, bell, globe, pin, info, shield, logout, trash, edit, user, star, chat. Nothing else; add an SVG there if needed.
- Leave the dead `profile*`/`guest*`/`trustCounter*` styles in screenStyles.ts for 5.14 cleanup, as was done before.
- Commit: `feat(mobile): phase 5.10 profile`

**Hand-off from 5.10:**
- `ProfileScreen` is fully rewritten on `Screen` + `Header` (no title). The identity block sits on the paper with no card: 64 px `Avatar`, the name as `Text variant="title"`, and "N ta savdo · aʼzo YYYY" (`pfTrades`/`pfMemberSince`) from `userProfileData`, which only counts when `userProfileData.id === currentUser.id`; a `Skeleton` shows until then. The edit `IconButton` opens `openEditProfile()`.
- There are three hairline-bordered groups of `ListRow`s with inset `Divider`s. (1) Mening eʼlonlarim · N → `/my-trades` view products, Savdolarim (+ `Badge` unreadMessagesTotal), Hamyon, Bildirishnomalar (+ `Badge` unreadNotifications). (2) Til → a `Sheet` with three endonym rows and a check on the current one (no flags), Joylashuv (subtitle: region or `pfLocationAll`) → `openLocationPicker()`, Yordam → `https://t.me/<EXPO_PUBLIC_TELEGRAM_BOT_USERNAME>`, Admin (only for admins). (3) Chiqish (destructive).
- Delete account is a quiet transparent destructive row under the groups. It opens a confirm `Sheet` (danger + quiet buttons, not dismissible while loading) → `api.deleteAccount()` → toast `pfDeleted` → `logout()`. A server error whose message contains "active" maps to `pfDeleteBlocked`; anything else maps to `pfDeleteError`. No `Alert` or `window.confirm` is left. The footer reads "TrustTag · Versiya x.y.z" from `expo-constants`.
- Dropped: favourites ("My Saved Watchlist"), reviews, switch account, add product, and the Trust/tag guest logo. **Favourites now have no UI anywhere** (`favoriteProducts`/`fetchFavorites` stay in ShopDataContext, unused). A "Saqlanganlar" row can come back later if wanted. The guest state is `EmptyState icon="user"`.
- i18n: added 14 `pf*` keys (uz/ru/en) after `spUpdated`. The Text primitive uses `tone="muted"`, not `color`.
- Dead `profile*`/`guest*`/`trustCounter*` styles stay in screenStyles.ts for 5.14.

### 5.11 Notifications (`NotificationModal`)
- Full-height sheet, grouped by day, unread rows have an ink dot and 600 title. Each row says what happened and tapping goes to the thing (trade, product). "Hammasini oʻqilgan deb belgilash" quiet button. Strip emoji that the server puts in titles (e.g. `💬 `) at render time, server unchanged.
- Updates `unreadNotifications` in InboxContext.
- Commit: `feat(mobile): phase 5.11 notifications`

### 5.12 Remaining modals
FilterModal, LocationPickerModal, EditProfileModal, ReviewModal, ReportModal, ConfirmModal, AdminDisputeModal → Sheet primitive, new Input/Chip/Button, i18n check. One commit per two or three modals is fine.

### 5.13 Payment + Auth (`PaymentModal`, `AuthModal` ~2.6k lines: read in chunks)
- PaymentModal: plum preview of what will be held, method rows, one saffron "X soʻmni saqlovga qoʻyish".
- AuthModal: wordmark, one field per step, big OTP cells, provider buttons as plain outlined rows (no brand-coloured imitations beyond the required Google/Telegram marks). Split the file into `src/components/auth/*` only if it helps the redesign; behaviour must not change.
- Commit(s): `feat(mobile): phase 5.13 payment and auth`

### 5.14 Polish
- Dark mode: `useColorScheme` → dark tokens everywhere; check the TradeDark board.
- Accessibility: labels on every IconButton, 48dp audit, font scaling up to 1.3 without clipping, contrast check.
- Performance: FlatList tuning on feed/inbox, memoised rows, no animation on re-render.
- Web: `WebModalFrame` restyled (paper backdrop, centred 480px column).
- Delete `src/theme.ts` compat and `screenStyles.ts` once nothing imports them (`grep -rn "THEME\|screenStyles" mobile/src`).
- Then ask the user before merging to `main` (merging deploys).
