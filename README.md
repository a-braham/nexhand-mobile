# nexhand-mobile

The Nexhand member app (iOS / Android) — Expo SDK 58, React Native, Expo Router, TypeScript.

- Product & architecture: [`../nexhand-docs/SPEC.md`](../nexhand-docs/SPEC.md)
- API contracts: [`../nexhand-docs/API-M0.md`](../nexhand-docs/API-M0.md),
  [`../nexhand-docs/API-M1.md`](../nexhand-docs/API-M1.md) (M1a), [`../nexhand-docs/API-M2.md`](../nexhand-docs/API-M2.md)
  (M2a, Buyer Protection), [`../nexhand-docs/API-M3.md`](../nexhand-docs/API-M3.md) (M3, yard sales),
  [`../nexhand-docs/API-M4.md`](../nexhand-docs/API-M4.md) (M4, pop-ups and organizers),
  [`../nexhand-docs/API-M5.md`](../nexhand-docs/API-M5.md) (M5, markets and storefronts), `API-M6.md` (M6a: counter-offers,
  reviews and reputation, stall labels, preferences; on the nexhand-docs `m6a` branch); M1b endpoints are in nexhand-api's `openapi.json` (authoritative) and the handler docs in
  `chat.rs`, `notifications.rs`, `realtime.rs`, `momo.rs`

## What's in M0

| Area | Status |
|---|---|
| Phone + SMS OTP login (`login` modal: phone → code) | ✅ |
| Session in secure storage, refresh-and-retry on 401 (rotating refresh tokens, single in-flight refresh) | ✅ |
| Tabs: Discover · Map · Sell · Messages · Profile | ✅ (Orders open from Profile and from the Messages header; see M2a) |
| Profile: name, language, avatar upload (compressed to 512 px, presigned PUT with `size_bytes`), log out | ✅ |
| English + Kinyarwanda (device locale, then the user's saved locale) | ✅ (Kinyarwanda needs native review) |

## What's in M1a (member listings)

Browsing reads **Meilisearch directly** (`src/lib/search.ts`); everything behind login goes through the API.

| Area | Where |
|---|---|
| **Discover:** search bar, item feed (photo, price, sector, condition, negotiable, boosted badge), category chips, infinite scroll, pull to refresh, empty/error states | `(tabs)/index.tsx`, `components/item-feed.tsx` |
| **Filters sheet:** sort (boosted & newest / price / nearest), price range, condition, sector, negotiable, near me (expo-location → `_geoRadius` + `_geoPoint` sort). Shared by Discover, category pages and the Map | `filters.tsx`, `lib/browse.tsx` |
| **Category page** with subcategory chips | `category/[id].tsx` |
| **Item page** (Meili `id = "…"`): photo carousel, details, seller card → seller profile, approximate-area map (400 m circle, never a pin), Save, Share (deep link `nexhand://item/<id>`), Report, Message seller / Make an offer (M1b) | `item/[id].tsx`, `seller/[id].tsx` |
| **Map tab:** `react-native-maps`, items in the visible region (`_geoBoundingBox`, ≤ 500), supercluster clustering, same filters, tap → item. **Web:** list fallback | `components/items-map(.web).tsx`, `lib/clusters.ts` |
| **Sell (camera-first):** camera / library, resize to ≤ 1600 px JPEG (expo-image-manipulator) before upload, up to 10 photos with reorder/remove, per-photo progress and retry; all item fields; location from GPS or a map pin (Kigali only; the sector is derived from the pin, M1b); short prohibited list → full list. Save draft → quote → Publish | `(tabs)/sell.tsx`, `components/item-form.tsx`, `lib/upload.ts`, `prohibited.tsx` |
| **Payment screen:** amount, reference code (copy), manual MoMo steps with a **Dial** button (`tel:` with `#` → `%23`) and transaction-id form, mock **"Simulate payment"** (dev only), polling every 3 s, confirmed / rejected (reason) / failed / expired → Try again | `payment/[id].tsx` |
| **Profile → My listings** by status with actions: edit (`band_upgrade_required` → band-upgrade payment), publish / pay, renew, boost (options from `GET /v1/pricing`), stock, mark sold, delete draft / archive. Handles `in_review`, `photos_required`, `profile_incomplete` | `listings/`, `listings/edit/[id].tsx` |
| **Profile → Saved** and **Payments** history | `saved.tsx`, `payments.tsx`, `lib/favorites.tsx` |
| **Report** sheet (reasons from the contract, `409 already_reported`) | `report.tsx` |

API types are generated from the OpenAPI document: `npm run gen:api` (reads `../nexhand-api/openapi.json`,
or `OPENAPI_SOURCE`) writes `src/lib/api-schema.d.ts`; `src/lib/types.ts` narrows the string enums. The generator
runs through `npx openapi-typescript@7.13.0` because its peer range (TypeScript 5) conflicts with SDK 58's TypeScript.

## What's in M1b (chat, offers, notifications, guests)

| Area | Where |
|---|---|
| **Guest browsing:** Discover, search, filters, categories, item, seller profile and map work without login; shared item links open the item. Actions (sell, save, message, offer, report, block, my listings, payments, notifications) open the **login modal** over the current screen; after login the user is back where they were and the action they tried runs (`useRequireLogin`). Signed-in-only routes are in `Stack.Protected … redirectTo="login"`; Sell / Messages / Profile tabs show a login prompt to guests | `_layout.tsx`, `login.tsx`, `lib/require-login.ts`, `components/login-prompt.tsx` |
| **Messages tab:** conversations (most recent first, cursor), unread per chat, `unread_total` badge on the tab, previews for offers / system lines, pull to refresh | `(tabs)/messages.tsx` |
| **Thread:** inverted list, newest first, scroll up for older pages (cursor); marks read on open / focus / new message; read receipt (“Seen”) from `other_last_read_at`; item header (→ item page) with the **agreed price** from `accepted_offer`; composer (1–2000 chars, Enter sends on web), `429 rate_limited` and `403 blocked` handled; `blocked` replaces the composer with a notice; long-press a message → **report message**; header → the other member's profile | `chat/[id].tsx`, `components/chat-bits.tsx` |
| **Offers:** “Make an offer” on negotiable items (item page and thread; ≤ price; `offer_pending`, `not_negotiable`, `own_item`); offer cards with status and 48 h expiry; seller Accept / Decline, buyer Withdraw; system lines localized from `event` (`offer.accepted` / `declined` / `withdrawn`) | `offer.tsx`, `components/chat-bits.tsx` |
| **Realtime:** `POST /v1/ws/ticket` → `ws(s)://<API>/v1/ws?ticket=…` (derived from `EXPO_PUBLIC_API_URL`); `message.new`, `conversation.read`, `offer.updated`, `notification.new`, `block.changed` (an open thread enables/disables its composer at once); reconnect with jittered backoff (1 s → 30 s) and a new ticket; a `resync` event after every (re)connect makes screens refetch over REST; disconnects in the background and reconnects on foreground (AppState). The thread polls every 10 s only while the socket is down | `lib/realtime.tsx` |
| **Notifications:** bell with unread count (Discover, Messages), list with mark-one / mark-all read; tap → message/offer → thread, payment → payment, listing → my listing. Texts are localized in the app from `kind` + `payload` | `notifications.tsx`, `components/notification-bell.tsx`, `lib/notification-links.ts` |
| **Push (iOS / Android):** after login: permission → Expo push token → `POST /v1/me/push-tokens`; logout → `DELETE /v1/me/push-tokens/{token}` (before the session ends). Tapping a push (also the one that launched the app) navigates like the in-app list. No push on web | `lib/push.ts`, `lib/push.web.ts` |
| **Profiles & blocking:** seller screen uses `GET /v1/users/{id}` (works with zero listings; signed in it includes `blocked_by_me`): avatar, verified, member since, live items, Block / Unblock, Report member; Profile → **Blocked members** (`GET /v1/me/blocks`) with unblock | `seller/[id].tsx`, `blocked.tsx` |
| **Sector from the pin:** the sector picker is gone (`sector_id` is no longer accepted); the form calls `GET /v1/sectors/locate` when the pin moves and shows “Sector, District” under it, or an inline error outside Kigali (`400 outside_service_area`) | `components/item-form.tsx`, `lib/catalog.ts` |
| **Payments:** `telerivet` — USSD dial + **optional** transaction id, then polling; `momo_openapi` — MoMo number (defaults to the account phone) → `POST /v1/payments/{id}/request-to-pay` → “approve the prompt on your phone”, polling; `409 prompt_pending`, `502 provider_unavailable`; `status_reason` codes (APPROVAL_REJECTED, NOT_ENOUGH_FUNDS, PAYER_NOT_FOUND, EXPIRED, timed out) shown as localized messages (generic fallback) with “Send the prompt again”. `mock` and `manual` as before | `payment/[id].tsx` |

### Push notifications in development

`getExpoPushTokenAsync` needs an EAS **projectId** (`extra.eas.projectId` in the app config, set by
`npx eas-cli init`). This project has none yet, so in development the token request fails: the app logs
`[push] not registered: …` and carries on (in-app notifications and realtime still work). Push also doesn't work
on simulators or in **Expo Go on Android** (SDK 53+); use a development build on a real phone. `expo-notifications`
is configured as a plugin in `app.json` (rebuild native apps after changing it).

## What's in M2a (Buyer Protection)

Every in-app purchase is a Buyer Protection order ([API-M2.md](../nexhand-docs/API-M2.md)). Order screens show
buttons from the order's `actions` only; the app doesn't re-derive the rules.

| Area | Where |
|---|---|
| **Buy with protection** on the item page (not on your own items; Meilisearch only has items in stock). Guests get the login modal and the add runs after login. A line under the buttons shows the fee from `GET /v1/pricing` → `protection` and links to **How it works**. Buy is the primary button above `recommend_over_rwf` or when the seller isn't verified | `item/[id].tsx`, `protection.tsx` |
| **Cart** (bag icon with the line count on Discover and the item page; Profile → Cart): one group per seller with price, protection fee and total, quantity stepper (offer lines stay at 1), remove, unavailable lines flagged (`item_status` / “only N left”), pickup or delivery per seller, short Buyer Protection note. The count is refetched on login, realtime `resync`, `offer.accepted` and `order.updated` | `cart.tsx`, `lib/cart.tsx`, `components/order-bits.tsx` |
| **Checkout:** `POST /v1/checkout` with one `Idempotency-Key` per attempt; after a network error the button becomes “Try again” and reuses the key (changing the cart or fulfilment starts a new attempt). `409 cart_empty` / `nothing_available` / `idempotency_key_reused` are shown and the cart is refetched. The summary lists one order per seller with a live countdown to `expires_at`, **Pay** (existing payment screen; `POST /v1/orders/{id}/pay` when the payment is gone) and the lines that failed (`just_sold` / `unavailable`; they stay in the cart) | `checkout/[id].tsx`, `lib/orders.ts` |
| **Payment screen** for `order_escrow`: hold countdown instead of the expiry date, “View order”, Try again → `POST /v1/orders/{id}/pay` (`409 order_not_payable` once the hold ends) | `payment/[id].tsx` |
| **Orders** — Profile → **Orders** (also the receipt icon in the Messages header): Buying / Selling, Open / Done, cursor paging, refetch on `order.updated` | `orders/index.tsx` |
| **Order detail:** status and what it means for me, deadlines (hold countdown, handover / confirm deadlines), buyer **pickup code** (large, with a warning; only while `funded`) and **pickup place** (sector, opens Apple / Google Maps at the exact point); seller **Enter pickup code** (numeric keypad sheet; `wrong_code` → `tries_left`, and at 0 or on `429 code_locked` the `locked_until` time in the app's locale), **Mark delivered**, **Cancel** with the consequences spelled out (paid: full refund to the buyer, counts against the seller); buyer **Confirm received**, **Open a dispute** / view it; items, price + fee, link to the chat, timeline. Realtime `order.updated` refreshes it | `orders/[id].tsx`, `handover.tsx` |
| **Disputes:** reason, details (10–2000), up to 6 photos (camera on phones, library everywhere; compressed, uploads purpose `evidence`); thread with the other party and the arbiter, reply with photos, decision (release / refund / split %) and the arbiter's note when resolved | `dispute/new.tsx`, `dispute/[id].tsx`, `components/evidence-photos.tsx` |
| **Payouts:** Profile → **Payouts**: payout number (`GET/PUT /v1/me/payout-method`, MTN 078/079 only: `400 not_mtn_number` is translated) and my payouts (sale / refund, status, MoMo ref; tap → order) | `payouts.tsx` |
| **Chat:** with an agreed price, the buyer gets **Buy now with protection** (adds the item, opens the cart at the agreed price) | `chat/[id].tsx` |
| **Notifications:** `order.*` → order, `dispute.*` → dispute, `payout.sent` → payouts, `payment.rejected` for an order → order (in-app list and push taps); texts localized from `kind` + `payload` (`role: seller` variants for completed / refunded) | `lib/notification-links.ts`, `notifications.tsx` |

### M2b: escrow on Solana

When the API runs with `SETTLEMENT_BACKEND=solana`, new orders are escrowed by the `nexhand_escrow` program
(API-M2.md, "M2b"). Members still pay and get paid in RWF; nothing in the flows changes. On an order with
`settlement_backend: solana`, the order screen (buyer and seller) has a collapsed **Protected on Solana** section:
the short explanation, the amounts held in USDC (2 decimals) and the RWF/USDC rate, **View escrow** (explorer link)
and the escrow's transactions (action, status, short signature; tap opens the explorer). Ledger orders look as
before. Links use `cluster=custom` against a local validator and only open on the machine running it
(`components/chain-escrow.tsx`).

(Keeping the screen awake while the code is shown came in M6a; the pickup QR and the seller's scanner in M6a.1.)

## What's in M3 (yard sales)

A yard sale is an event hosted by one member at a private address over 1–3 days; one Yard Sale Pass covers every
item at it ([API-M3.md](../nexhand-docs/API-M3.md)). Discovery reads the Meilisearch `events` index; the sale page
reads `GET /v1/events/{id}` (login optional) because the address, `rsvped` and the live flags depend on the viewer.

| Area | Where |
|---|---|
| **Yard sales list** (public): `events` index, `ends_at > now`, sorted by `starts_at`; **Open now** chip; **Within 5 km** chip (`_geoRadius`, starts from the browse “near me” location when it's set). Entry: the **Yard sales** chip first on Discover; empty RSVPs link here | `yard-sales.tsx`, `components/event-bits.tsx` (`EventCard`) |
| **Yard sale page** (public, deep link `nexhand://yard-sale/<id>`, Share): cover, title, “Open now” (`open_now`) / “Happening now” (`session_now`), schedule in Kigali time (UTC+2), host → profile, RSVP count, approximate area (circle of `area_radius_m` around `location_public`), the exact address with **Open map** and why it's visible (`address_visible`) when the API returns it, description, **Report** (`target_type: event`), and the items at the sale (Meili `items`, `event.id = "…"`). **RSVP** / **Cancel RSVP** (guests get the login modal; `own_event`, `rsvp_closed`, `blocked` shown). Host sees **Manage** instead. Refreshes on realtime `event.updated` | `yard-sale/[id].tsx` |
| **Item badge**: “At a yard sale · Sat” on item cards and on the item page (tap → the sale), from the item document's `event` | `components/item-card.tsx`, `item/[id].tsx` |
| **Host: create / edit**: title, description, cover (camera / library, compressed, upload purpose `event_cover`), address, pin (GPS or map; sector shown from `sectors/locate`), schedule editor (1–3 days: date + opens / closes in Kigali time; a close time at or before the open time means past midnight; local checks for length, order, `max_days`; the API's `schedule_invalid` detail is shown). Edit sends only changed fields; once a published sale has started the place and schedule are locked | `my-yard-sales/new.tsx`, `my-yard-sales/edit/[id].tsx`, `components/event-form.tsx`, `components/schedule-editor.tsx` |
| **Host view**: status with what to do next (draft checklist and the pass fee from `GET /v1/pricing` → `yard_sale`, in review, awaiting payment, ended with leftover grace, cancelled with reason, removed with reason), **Publish** → payment screen (`yard_sale_pass`) or live at once when the fee is 0; `profile_incomplete`, `cover_required`, `items_required`, `schedule_invalid`, `in_review`, `not_publishable` shown with a shortcut to fix them; **Open now** switch (`not_open_hours`); items with **Remove** (warns that a pass-covered item goes back to draft); **Cancel** with a reason; **Delete** for draft / in review / awaiting payment | `my-yard-sales/[id].tsx` |
| **Attach items** (sheet): my draft / active / expired items (`GET /v1/me/items?status=`), multi-select, items at another sale disabled; `AttachResult.failed` listed per item with the reason | `my-yard-sales/attach.tsx` |
| **Lists**: Profile → **My yard sales** (`GET /v1/me/events?status=current|past`, cursor) and **My RSVPs** (`GET /v1/me/rsvps`) | `my-yard-sales/index.tsx`, `rsvps.tsx` |
| **Bundle prompt**: `GET /v1/me/yard-sale-suggestion` → dismissible card on Sell and My yard sales; “Start a yard sale” opens the form with those items, which are attached right after creating (failures listed). Dismissal is kept on the device for that set of items | `components/event-bits.tsx`, `lib/storage.ts` |
| **Item rules**: an item at a sale shows where it is on My listings → listing (and pass / leftover coverage); its edit form hides the location (`409 at_event`); `409 event_not_published` on publish is explained with a link to the sale | `listings/[id].tsx`, `listings/edit/[id].tsx`, `components/item-form.tsx` |
| **Orders**: `Order.event` → “Pick up at the yard sale” with the schedule, and the address + Open map once funded (“shown once paid” before) | `orders/[id].tsx` |
| **Payment screen**: `yard_sale_pass` → “View yard sale”; Try again re-publishes the sale (same open payment or a new one) | `payment/[id].tsx` |
| **Notifications**: `event.published` / `in_review` / `ended` (host) → host view; `open` / `starting` / `changed` / `cancelled` → the sale page; `removed` → by `role` (host → host view, rsvp → the sale page). Push taps behave the same | `lib/notification-links.ts` |
| **M2b wording**: “Protected on Solana” says where the money is now: locked (funded / delivered), released to the seller, refunded to the buyer, split by the arbiter's decision, held while the dispute is decided. The state comes from `Order.escrow_state`; null reads as locked. Transaction action `sweep` → “Sent to the ramp” | `components/chain-escrow.tsx` |

## What's in M4 (pop-ups and organizers)

A pop-up is an organizer's one-off sale at a public venue where many sellers book tables
([API-M4.md](../nexhand-docs/API-M4.md)). It is an `Event` with `type: "pop_up"`; the app opens it on its own page.
Creating and editing pop-ups, venues and table types stays on the **web console** (`EXPO_PUBLIC_WEB_URL` +
`/organizer`); the app links there.

| Area | Where |
|---|---|
| **Discovery:** the events list has **Yard sales / Pop-ups** chips (`?type=pop_up`; Discover has a **Pop-ups** chip). Pop-up cards show the venue, “Tables from …” and tables left from the `events` index (`venue`, `tables { from_rwf, available }`). “Open now” is hidden for pop-ups. Items at a pop-up carry the badge “At <pop-up> · Sat” | `yard-sales.tsx`, `components/event-bits.tsx` |
| **Pop-up page** (public, deep link `nexhand://pop-up/<id>`, Share): cover, schedule (Kigali), **venue** with photo, public address, **Open map** and an exact pin (`radius 0` → marker; a link on web), organizer, description, **table types** (fee, refundable deposit, `available` of `quantity`), `bookings_open` / `bookings_close_at` / approval mode, **your booking** (`my_booking` → booking), RSVP (“interested”: reminders and changes), Report, items at the pop-up. The organizer sees **Manage**. `GET /v1/events/{id}` for a pop-up on the yard sale route (old links, notifications) redirects here, and the yard sale host view redirects to the organizer view. Refreshes on `event.updated` / `booking.updated` | `pop-up/[id].tsx`, `components/booking-bits.tsx` |
| **Book a table:** confirm sheet with fee, deposit, the 30-minute hold, approval mode and the refund rules → `POST /v1/events/{id}/bookings` → the existing **payment screen** (`table_fee`: hold countdown, “View booking”, **Try again** → `POST /v1/bookings/{id}/pay`: the open payment, or a new one while the hold lasts; `409 booking_not_payable` after) or straight to the booking when the table is free. `own_event`, `bookings_closed`, `sold_out`, `already_booked`, `blocked`, `profile_incomplete` are translated | `pop-up/[id].tsx`, `payment/[id].tsx`, `lib/bookings.ts` |
| **My table bookings** (Profile): current (including checked in while the pop-up runs, so the pass stays at hand) / past, cursor, refetch on `booking.updated` | `bookings/index.tsx` |
| **Booking (seller):** what the status means; hold countdown + **Pay** (`POST /v1/bookings/{id}/pay`); fee and deposit with their states (held by Nexhand / in escrow / refunded / released / paid to the organizer); **refund rules** (before `fee_refundable_until`: fee + deposit; after: deposit only; awaiting approval: everything); the **check-in pass**: QR of `check_in_qr` (`react-native-qrcode-svg`) and the 6-digit code; check-in time; cancel (with the consequence spelled out, until the start); who cancelled / why it was rejected; **items at the table** (attach: the M3 picker with `bookingId` → `POST /v1/bookings/{id}/items`, failures listed; remove → `DELETE …/items/{item_id}`, warns that a booking-covered item goes back to draft); **contest a no-show** (10–2000 chars) before `contest_until`, then the decision and note | `bookings/[id].tsx`, `my-yard-sales/attach.tsx` |
| **Organizer** (Profile → Organizer): not an organizer → the pitch and **Apply**, or the application status (pending / rejected with the reason → apply again). Organizer → their pop-ups (`GET /v1/me/events?type=pop_up`; current / past, cursor; My yard sales uses `type=yard_sale`) and a link to the web console | `organizer/index.tsx` |
| **Organizer view of a pop-up:** status (draft / in review → publish on the web; cancelled → everyone refunded; removed with reason), **Check in sellers**, the organizer summary (tables booked, bookings by status, fees held, 15 % commission, payout, deposits held, settled time), **bookings** by status with **Approve** in the row; a booking opens the same booking screen with the organizer's actions (approve, **reject with a reason** (full refund), cancel (full refund)) | `organizer/[id].tsx`, `bookings/[id].tsx` |
| **Check in sellers:** `expo-camera` scanner (QR only, permission asked in place, “Open settings” when denied for good) → `POST /v1/events/{id}/check-in { qr }`; texts that aren't `nexhand://check-in/<id>/<code>` are refused locally; the same code isn't sent twice in a row; scanning pauses on each result and resumes after a few seconds or on **Next seller**. Manual **6-digit code** fallback (`{ code }`). A big result card for success (seller, table, deposit back) and for each error: `code_not_found`, `already_checked_in`, `check_in_closed`, `not_confirmed` (title + the API's detail + what to do) | `organizer/check-in.tsx` |
| **Organizer application:** organization name, description, usual venues, ID front (required), ID back, selfie (front camera), RDB certificate (optional): camera or library, compressed, uploaded with purpose `kyc` (private: the app keeps the `object_key`) → `POST /v1/me/organizer-application` | `organizer/apply.tsx`, `lib/upload.ts` (`uploadKycDocument`) |
| **Notifications:** `event.*` are worded and routed by `payload.type` (pop-up → pop-up page, or the organizer view for organizer kinds; older notices without `type` still land via the screens' redirects); `booking.*` → the booking (seller or organizer view; the organizer's `booking.contest_resolved` → the organizer view); `payment.*` with `booking_id` → the booking, with `event_id` → the yard sale host view (pop-ups → organizer view); `event.settled` → the organizer view; `organizer.approved` / `rejected` → Organizer. Texts per kind; `booking.cancelled` by `by` (seller → the organizer's copy), `booking.contest_resolved` by `decision`. Push taps behave the same | `lib/notification-links.ts`, `notifications.tsx` |
| **Listings and orders:** an item at a pop-up (`Item.event.type`) says “At your table: <pop-up>” and opens the pop-up; a pre-order at a pop-up (`Order.event.type`) reads “Pick up at the seller's table at the pop-up”, with the venue address and Open map, and links to the pop-up | `listings/[id].tsx`, `orders/[id].tsx` |
| **Payouts:** kinds `organizer` (table fees) and `deposit` (no-show deposit); rows open the booking (`booking_id`) or the organizer view (`event_id`) | `payouts.tsx` |

## What's in M5 (markets and storefronts)

A market is an organizer's recurring market at a public venue where vendors rent a stall by the month
([API-M5.md](../nexhand-docs/API-M5.md)). It is an `Event` with `type: "market"` and a weekly `recurrence`; stalls
are monthly subscriptions paid ahead with the existing payment screen. Verified sellers and stall holders get a
storefront that members can follow. Creating a market and editing its rule, venue and stall types stays on the web
console, like M4.

| Area | Where |
|---|---|
| **Discovery:** the events list has a **Markets** chip (`?type=market`; Discover has a **Markets** chip too). Market cards show the venue, vendor count, stalls left, “Stalls from … a month”, the rule in words and the next day (`recurrence`, `next_day`, `vendor_count` from the `events` index); markets are sorted by `next_day_at`. Items at a market carry “At <market>” | `yard-sales.tsx`, `components/event-bits.tsx` |
| **Market page** (public, deep link `nexhand://market/<id>`, Share): cover, the weekly rule in plain words (“Every Saturday, 07:00–16:00, until 21 Feb”; every N weeks; “from …” before the first day), next day, the coming days with cancelled ones (`recurrence.skip`) marked “No market”, venue with address, Open map and pin, organizer, description, **stall types** (monthly fee, left of total), your stall (`my_stall`), **vendors** (→ their storefront, or profile when they have none), RSVP, Report, items at the market. Yard sale / pop-up routes redirect markets here. Refreshes on `event.updated` / `stall.updated` | `market/[id].tsx`, `components/market-bits.tsx`, `lib/markets.ts` |
| **Take a stall:** confirm sheet (first month, the hold from `GET /v1/pricing` → `market.hold_minutes`, approval mode, monthly renewal and grace, cancel rules) → `POST /v1/events/{id}/stalls` → the payment screen (`stall_subscription`: `details.first` → hold countdown and **Try again** → `POST /v1/stalls/{id}/pay`; renewals → `/renew`; “View stall”) or straight to the stall when it's free. `own_event`, `stalls_closed`, `sold_out`, `already_subscribed`, `blocked`, `profile_incomplete` are translated | `market/[id].tsx`, `payment/[id].tsx` |
| **My stalls** (Profile): current / past (`GET /v1/me/stalls`), cursor, refetch on `stall.updated` | `stalls/index.tsx` |
| **Stall (vendor):** status and what it means; hold countdown + **Pay**; approval deadline; **paid through** and grace (“kept until …”); the **next month** (`renewal`: dates, amount, pay by) → `POST /v1/stalls/{id}/renew` → payment (or the open renewal payment); **months** (`periods` with their states: held, settled, refunded); **items at the stall** (attach: the M3 picker with `stallId` → `POST /v1/stalls/{id}/items`, `failed` reasons listed; remove warns that a stall-covered item goes back to draft); **cancel** with the consequence spelled out (pending: everything back; active: stays until `paid_through`, a month paid ahead refunded, the current one not; grace: ends now) and **Keep my stall** (`resume`) while `cancel_at_period_end`; ended / cancelled / rejected with who and why (system codes `unpaid`, `payment_timeout`, `market_ended`, `approval_timeout` in words, here and in notifications) | `stalls/[id].tsx`, `my-yard-sales/attach.tsx` |
| **Stall (organizer):** the vendor, approve, **reject with a reason** (full refund), **end with a reason** (every unsettled month refunded) | `stalls/[id].tsx` |
| **Organizer:** Pop-ups / Markets chips (`GET /v1/me/events?type=market`). **Organizer market view:** status, rule, the `market_summary` (stalls taken, by status, monthly fees, held, settled, 15 % commission, paid out), the coming days with **Cancel this day** (optional reason → `POST /v1/events/{id}/days/{date}/cancel`; `already_started`, `last_market_day` translated), stalls by status (`GET /v1/events/{id}/stalls`) with Approve in the row; links to the public page and the web console. Payouts and settlement notices for a market land here (the pop-up organizer view redirects) | `organizer/index.tsx`, `organizer/market/[id].tsx` |
| **Seller verification** (Profile): the pitch, ID front (required), back (optional), selfie (front camera), uploaded with purpose `kyc` (private, `object_key`) → `POST /v1/me/verification`; status pending / approved / rejected or revoked with the reason, and **Apply again**. The session's roles are re-read (`GET /v1/me`) when the badge changes. The document picker is shared with the organizer application | `verification.tsx`, `components/kyc-docs.tsx`, `organizer/apply.tsx` |
| **Storefront** (public, deep link `nexhand://s/<slug>`, Share): banner, avatar, Verified badge, name, sector, followers / items / sales, bio, **Follow / Following** (`POST/DELETE /v1/users/{id}/follow`; guests get the login modal), the markets they're at with the next day, link to the member profile, and their live items (Meilisearch `seller.id`). Opened from profiles, item pages (`seller.storefront_slug`) and market vendors | `s/[slug].tsx`, `seller/[id].tsx`, `item/[id].tsx` |
| **My storefront** (Profile): eligibility (verified, or a running stall) and what to do if not; hidden when no longer eligible; closed (saving reopens); taken down by Nexhand with the reason (no editing). Banner (upload purpose `storefront_banner`, 3:1 crop), name (2–60), address (slug suggested from the name, checked locally: 3–30 of a–z, 0–9, single hyphens; `slug_taken` translated), bio (≤ 1000), sector → `PUT /v1/me/storefront`; **Close** → `DELETE` | `my-storefront.tsx` |
| **Following** (Profile): `GET /v1/me/following`, newest first, cursor → storefront | `following.tsx` |
| **Listings and orders:** an item at a stall (`event.type: market` or `covered_by: stall_subscription`) says “At your stall: <market>” (no listing fee while paid, 14 days after) and opens the market; a pre-order at a market reads “Pick up at the seller's stall at the market” | `listings/[id].tsx`, `orders/[id].tsx` |
| **Notifications:** `verification.*` → Verification; `storefront.new_items` → the storefront (“N new items, including …”, titled with the storefront's name), `storefront.removed` / `restored` → My storefront; `market.tomorrow` (with the followed vendors' names) / `market.day_cancelled` → the market; `stall.*` and `payment.*` with `stall_id` → the stall (vendor or organizer copy: `stall.lapsed` / `stall.ended` by `role` and `by`); `event.*` with `type: market` → the market or the organizer market view; `event.settled` for a market → the organizer market view. Push taps behave the same. Realtime `stall.updated` refreshes the market, stall, my stalls and organizer screens | `lib/notification-links.ts`, `notifications.tsx` |
| **Payouts:** refunds with `stall_id` read “Stall refund” and open the stall; organizer payouts read “Table and stall fees” | `payouts.tsx` |

Camera: `expo-camera` is configured in `app.json` (camera usage string shared with expo-image-picker, no microphone,
barcode scanner on). Rebuild native apps after pulling; Expo Go includes expo-camera.

## What's in M6a (round-2 designs)

The app follows the round-2 frames (`nexhand-docs/Designs/NexHand Mobile/`), DESIGN-REVIEW D1–D11 and
DESIGN-BRIEF §2–§3 ([API-M6.md](../nexhand-docs/API-M6.md) for the new endpoints).

| Area | Where |
|---|---|
| **Theme (D7):** light and dark token sets with the same names as web and dashboard (`canvas`, `surface`, `muted`, `ink`, `ink-muted`, `border`, `primary`, `brand`, `primary-soft`, `accent`, `danger`, `success`, `warning`, …). `ThemeProvider` + `useTheme()` / `useColors()` / `makeStyles((c) => …)`; no raw hex in components. **Light / Dark / System**: System follows the phone (`useColorScheme`); members save the choice with `PATCH /v1/me { theme }` (it follows them to every device), guests keep a device value (`nexhand.theme`). With nothing saved the app is **light** (the default on every platform). Status bar, navigation theme and headers follow it; `app.json` has `userInterfaceStyle: automatic` | `constants/theme.ts`, `lib/theme.tsx` |
| **Brand:** full-bleed app icon, Android adaptive + monochrome icon, splash (mark on the canvas, dark variant) and favicon, rasterised from `eight.svg` / `nine.svg` (copies in `assets/brand/`). `Wordmark` / `Mark` components (react-native-svg; the ink follows the theme, the hands "x" uses the `logoMark` token: brand teal in light mode, accent yellow in dark). The dark splash is the mark in accent yellow (`assets/brand/splash-dark.svg`) | `assets/images/`, `components/brand.tsx` |
| **Navigation (D1):** Discover · Map · **(+)** · Orders & Chat · Profile. The yellow (+) opens the **Sell menu** sheet (post an item → `/post`, start a yard sale, book a pop-up table, create an event / apply). Cart and bell with count badges in the Discover header | `(tabs)/_layout.tsx`, `sell-menu.tsx`, `components/sell-menu.tsx`, `post.tsx` |
| **Counter-offers (D5):** offer cards follow the turn rules (`proposer_id` / `made_by`): the member who made the open offer can only withdraw; the other side accepts, declines or counters (`POST /v1/offers/{id}/counter`, the offer sheet in counter mode). Pending (your turn / their turn, time left), countered, accepted (agreed price + **Buy now**), declined, withdrawn, expired with the time; TTL from `/v1/pricing` `offers`. 409 `not_your_turn`, `offer_not_pending`, `not_negotiable` translated; realtime `offer.updated`; `offer.countered` notifications open the chat. Chat header: compact reputation, no call button or presence | `chat/[id].tsx`, `offer.tsx`, `components/chat-bits.tsx` |
| **Reviews (D6):** leave a review from the order when `actions.review` (stars + text; limit and window from `/v1/pricing` `reviews`), the review on the order with the seller's one reply, the seller's reviews list (`GET /v1/users/{id}/reviews`), report a review (`target_type: review`), `review.received` / `review.replied` notifications | `review/[id].tsx`, `reviews/[id].tsx`, `components/review-bits.tsx`, `lib/reviews.ts` |
| **Reputation (DESIGN-BRIEF §2.2)**: sales, disputes lost, followers (public storefronts only), member since, Verified on the seller row, the average once `min_to_show` is reached, otherwise "New seller". Full on the item seller row, seller profile and storefront; compact in the chat header and the cart / checkout / order seller rows. Since M6a.1 it comes with the response (see below) | `components/reputation.tsx` |
| **Stall labels (D11):** "sign · number · type" on the storefront's markets, My stalls, market vendors and the stall screen. The vendor edits the trader's sign, the organizer sets the stall number (`PATCH /v1/stalls/{id}`, `number_taken`) | `components/stall-label-editor.tsx`, `stalls/*`, `organizer/market/[id].tsx` |
| **Settings (D2: preferences only):** language, appearance (Theme picker), notifications (`GET/PUT /v1/me/notification-preferences`; orders and money always on), blocked members, edit profile, verification, payout number, terms, log out. Guests get language and appearance | `settings/*`, `lib/preferences.ts` |
| **Orders & Chat tab:** Chats / Buying / Selling; the orders list is shared with `/orders` | `(tabs)/messages.tsx`, `components/orders-list.tsx` |
| **Restyled screens:** Discover (skeleton, error, open-now banner and Items / Happening segment from the `events` index), Item (guest log-in sheet, large text and 360 px safe), Happening (`/yard-sales`), Map (event pins, list panel), Cart, Checkout, every payment state, Payments history, Orders states, Order (pickup code kept awake with `expo-keep-awake`, mark delivered + cancel), seller code entry (wrong / locked), Profile hub, Saved, Notifications, Storefront, My listings, My stalls, Welcome (first launch), phone / code / create profile, Sell photos, listing fee, boost, Start yard sale, Book table, My booking, Check-in scanner, Apply organizer, Verification, Open dispute, Dispute thread, Report sheet, empty and offline states | `src/app/**`, `components/states.tsx`, `components/guest-sheet.tsx`, `components/happening.tsx` |
| **i18n:** ICU plurals in `t()` (`{count, plural, one {# item} other {# items}}`, `=N`; `Intl.PluralRules` with a `one` = 1 fallback for `rw`); count strings converted in EN and RW. New M6a strings sit in marked blocks in both dictionaries | `lib/i18n.tsx` |
| **Placeholders:** image slots that aren't API photos show a labelled `PlaceholderArt` box; the SVGs and what each should become are listed in `assets/placeholders/README.md` | `components/placeholder-art.tsx`, `assets/placeholders/` |

### M6a.1 (API OpenAPI 0.10.0, [API-M6.md](../nexhand-docs/API-M6.md) §7)

| Area | Where |
|---|---|
| **Pickup QR (buyer, frame `Order Pickup · Default`):** while the order is `funded` the code card shows `Order.pickup_qr` as a QR (black on white in both themes, so it scans from a dark screen) with the 6-digit code above it and the lock rule ("5 wrong tries lock handover for 15 minutes", from `/v1/pricing`); the screen stays awake | `orders/[id].tsx` |
| **Seller scans the QR (frame `Order · Seller scans QR`):** **Scan <buyer>'s QR** on the order (or **Scan QR** on the code screen) opens the handover step in scan mode (`expo-camera`, as the check-in scanner). Text that isn't `nexhand://pickup/<order_id>/<token>`, or is for another order, is refused locally (no try used); otherwise `POST /v1/orders/{id}/handover { qr }`, with the same `wrong_code` (`tries_left`), `code_locked` and `validation_error` handling as the code. **Type the 6-digit code instead**; a refused camera explains itself and falls back to the code | `handover.tsx`, `lib/orders.ts` (`parsePickupQr`) |
| **Reputation from the response:** cart groups (`groups[].seller.reputation`), checkout and order (`seller.reputation`) and the storefront (`reputation`); the per-seller `GET /v1/users/{id}` calls and their cache are gone (the item, seller and chat screens still load the profile) | `components/order-bits.tsx` (`CompactSeller`), `s/[slug].tsx` |
| **Review summary:** the seller reviews page's stats use `summary { count, average }` (null average: "New seller"). The frame has no per-star bars, so `summary.stars` isn't drawn | `reviews/[id].tsx`, `components/review-bits.tsx` |
| **Timings from `/v1/pricing`:** wrong-code / lock copy (`pickup_code.max_attempts`, `lock_minutes`), the check-in window (`events.check_in_opens_hours`: organizer page, check-in hint, seller pass) and the RSVP reminder copy (`events.reminder_hours`). Nothing hardcoded; copy that needs a number waits for `/v1/pricing` | `handover.tsx`, `organizer/*`, `components/booking-bits.tsx`, `yard-sale/[id].tsx`, `pop-up/[id].tsx` |

New setting: `EXPO_PUBLIC_MEILI_INDEX_PREFIX` (optional, default empty) prefixes the Meilisearch index names, e.g.
`m6a_` to browse a branch API that writes `m6a_items`, `m6a_events`, `m6a_storefronts`.

## Run it

1. Start the backend: in nexhand-api run `make up` (Docker services) and `make run` (API on :8080).
2. Configure:
   ```bash
   cp .env.example .env
   ```
   `EXPO_PUBLIC_API_URL` defaults to `http://localhost:8080`, which works in the iOS Simulator and on web.
   **Android emulator:** use `http://10.0.2.2:8080`. **Physical phone:** use your computer's LAN IP,
   e.g. `http://192.168.1.20:8080` (phone and computer on the same Wi-Fi). The same applies to
   `EXPO_PUBLIC_MEILI_HOST`, and to presigned upload URLs — set `S3_ENDPOINT` and `MEDIA_PUBLIC_BASE_URL` in
   `nexhand-api/.env` to the LAN IP too (e.g. `http://192.168.1.20:9000`), or photo uploads will fail on the phone
   (and seeded photo URLs in Meilisearch point at `localhost:9000`, so they won't load on a phone either).
   `EXPO_PUBLIC_MEILI_SEARCH_KEY` is required for browsing: `make -s search-key` in nexhand-api.
   `EXPO_PUBLIC_MEILI_INDEX_PREFIX` (optional) prefixes the index names (`m6a_` for the m6a branch API).
   `EXPO_PUBLIC_WEB_URL` (default `http://localhost:3000`) is where the organizer links open (nexhand-web).
3. Install and start:
   ```bash
   npm install
   npx expo start
   ```
4. Browse as a guest, or log in with any Rwandan number (e.g. `0788123456`) from any action or `/login`. In
   development the API returns the code (`dev_code`), and the code screen shows it. Publishing needs a name on your
   profile.
5. Web (`npx expo start --web`) must run on **port 8081**: the API's development CORS only allows that origin.
   Open `http://localhost:8081/login` to log in.

### Against staging

The staging stack (see nexhand-deploy) is reached by IP over plain http, which Expo Go allows.

```bash
cp .env.staging.example .env.local   # fill in the IP and the search key
npx expo start                        # scan the QR code with Expo Go
```

`.env.local` overrides `.env`; delete it to go back to the local API (restart with `npx expo start -c` so the
values are re-inlined). Staging runs with `TEST_SHORTCUTS=true` until an SMS provider is set up, so the code
screen shows the OTP and the payment screen keeps the "Simulate payment" box (mock MoMo).

### Device testing notes

- **Expo Go** includes react-native-maps, expo-location, expo-image-manipulator and expo-image-picker, so the whole
  app runs in Expo Go (SDK 58). iOS uses Apple Maps (no key).
- **Android dev/store builds** need a Google Maps API key for react-native-maps (`android.config.googleMaps.apiKey`
  via `app.config.js`); not configured yet. Expo Go on Android works without it.
- Camera, GPS and the USSD dialer only make sense on a real phone. On web there is no camera button (library
  only), no map (list fallback; the sell form takes lat/lng by hand) and "Dial" becomes "Copy the USSD code".
- Payments: with `PAYMENTS_PROVIDER=mock` the payment screen shows a dev-only "Simulate payment" box; with
  `manual` it shows the MoMo steps and the transaction-id form (finance confirms in the dashboard); `telerivet`
  shows the same steps with an optional transaction id; `momo_openapi` asks for the MoMo number and sends a prompt.
- Realtime on a phone uses the same host as the API (`ws://<LAN IP>:8080/v1/ws`), so `EXPO_PUBLIC_API_URL` must
  be reachable from the phone.
- New sellers get free listings (`free_quota.new_seller`); items under the free band are always free. To see a fee,
  publish a few items ≥ 10,000 RWF first.

## Commands

```bash
npx expo start          # dev server
npx expo lint           # lint
npx tsc --noEmit        # typecheck
npx expo-doctor         # dependency / config checks
npx expo install <pkg>  # add Expo/RN dependencies (never plain npm install for those)
npm run gen:api         # regenerate src/lib/api-schema.d.ts from nexhand-api/openapi.json
```

## Layout

```
src/
  app/
    _layout.tsx         # providers; public routes + Stack.Protected (redirectTo="login") for signed-in routes
    login.tsx           # phone → code, as a modal over the screen that asked
    (tabs)/             # index (Discover), map, sell, messages, profile
    item/[id] seller/[id] category/[id] filters prohibited          # public
    chat/[id] offer notifications blocked report                    # signed in (M1b)
    listings/index listings/[id] listings/edit/[id] payment/[id] payments saved
    cart checkout/[id] orders/index orders/[id] handover            # signed in (M2a)
    dispute/new dispute/[id] payouts
    protection                                                      # public: how Buyer Protection works
    yard-sales yard-sale/[id]                                       # public (M3)
    my-yard-sales/index my-yard-sales/[id] my-yard-sales/new        # signed in (M3)
    my-yard-sales/edit/[id] my-yard-sales/attach rsvps
    pop-up/[id]                                                     # public (M4)
    bookings/index bookings/[id]                                    # signed in (M4): seller and organizer
    organizer/index organizer/[id] organizer/check-in organizer/apply
    market/[id] s/[slug]                                            # public (M5): market page, storefront
    stalls/index stalls/[id] organizer/market/[id]                  # signed in (M5): vendor and organizer
    verification my-storefront following
  components/           # ui, common (states, chips, badges), item-card, item-feed, item-form, picker,
                        # search-header, chat-bits, login-prompt, notification-bell,
                        # order-bits (cart icon, order rows, countdown), evidence-photos,
                        # area-map / items-map / location-picker (+ .web.tsx),
                        # event-bits (status, schedule, cards, item badge, bundle prompt),
                        # event-form, schedule-editor,
                        # booking-bits (booking status, rows, check-in QR pass, table types; M4),
                        # market-bits (stall status, rows, stall types, rule, days, vendors; M5),
                        # kyc-docs (identity document picker + upload; M4/M5)
  constants/theme.ts
  lib/
    api.ts              # typed client, refresh-and-retry
    api-schema.d.ts     # generated (npm run gen:api) — don't edit
    types.ts            # API types derived from the schema, with narrowed enums (+ realtime events)
    auth.tsx            # AuthProvider / useAuth / useUser (user is null for guests)
    require-login.ts    # useRequireLogin: run an action now, or after logging in
    realtime.tsx        # WebSocket, reconnect/backoff, AppState, unread badges
    push.ts push.web.ts # Expo push registration and tap handling (no-op on web)
    chat.ts             # conversations, messages, offers, users/blocks, notifications (API)
    notification-links.ts # notification kind → screen and localized text
    storage.ts          # session in expo-secure-store
    i18n.tsx            # EN + RW dictionary
    search.ts           # Meilisearch client, filters → filter/sort, item/map queries
    listings.ts         # items, payments (incl. request-to-pay), pricing, favorites, reports (API)
    catalog.ts          # cached categories / sectors / pricing, locateSector
    orders.ts           # cart, checkout (Idempotency-Key), orders, disputes, payouts (API, M2a)
    events.ts           # yard sales: host endpoints, RSVPs, suggestion; Kigali-time schedule helpers (M3)
    bookings.ts         # pop-ups: bookings, check-in, organizer application, my pop-ups, web console link (M4)
    markets.ts          # stalls, market days, verification, storefronts, follows; the rule in words, slugs (M5)
    cart.tsx            # CartProvider / useCart (header count)
    clock.ts            # useNow for countdowns
    browse.tsx          # shared search text + filters
    favorites.tsx       # saved item ids
    upload.ts           # compress + presigned uploads (size_bytes, progress)
    clusters.ts         # supercluster helpers for the map
    location.ts         # expo-location + Kigali bounds
    dialog.ts           # alerts/confirms that also work on web
    errors.ts format.ts phone.ts config.ts
```

## Known gaps

- M6a: Sell Camera opens the phone's camera (no in-app viewfinder) and the sell form is still one page, not a
  4-step wizard. Settings has no "Report a problem", terms page or "Check for updates" (no API / content). Saved has
  no "Price dropped". The M6a screens were
  type-checked, linted and bundled for web; a few were checked in the web build (light and dark), none on a device.
- M6a and M6a.1 Kinyarwanda strings (the marked blocks in `lib/i18n.tsx`) are a draft and need native-speaker review.
- M6a.1: the QR scanner was type-checked, linted and bundled, and the `{ qr }` handover was tested against the API
  with curl; it hasn't been run on a device.
- Push needs an EAS projectId and a development build on a real phone (see above); not exercised end to end.
- `telerivet` and `momo_openapi` payment screens were written against the contract but not run live (the dev API
  uses the `mock` provider).
- Reporting a message is a long press on the message (no visible menu).
- Photo reorder uses ← / → buttons (no drag and drop).
- Quantity can only be set when creating; afterwards it's changed with the stock action (`PATCH /v1/items/{id}`
  ignores `quantity`).
- Android Google Maps key not configured for dev/store builds (see above).
- Kinyarwanda strings for M1a, M1b, M2a, M2b, M3, M4 and M5 are a first draft and need native-speaker review
  (including the short weekday / month names used for yard sale dates, the M4 pop-up / booking / check-in wording,
  and the M5 market rule sentence (“Buri …”, full weekday names), stall, storefront and verification wording).
- Yard sales: the schedule editor uses typed dates and times (no native date picker dependency); there are no
  yard sale pins on the Map tab yet, and no “this weekend” filter.
- Typed routes: after adding routes, `.expo/types/router.d.ts` is regenerated by `npx expo start`.
- M5: no market creation or rule editing in the app (web console). No storefront search screen yet (the
  `storefronts` index exists); the Map tab has no market pins. A storefront's avatar is the member's profile photo.
  Stall screens, verification and the storefront editor were type-checked and bundled but not run against the API
  or on a device.
- M4: no venue, pop-up or table editing in the app (web console); no PDF picker for the RDB certificate (photo only
  in the app). Check-in errors name the seller only in the API's `detail` text, which the result card shows. The
  check-in screen and QR were type-checked and bundled but not run on a device.

The native `ios/` and `android/` folders are generated (Continuous Native Generation) — configure native
behaviour in `app.json`. Bundle id / package: `rw.nexhand.app` (placeholder until the brand/domain is final).
