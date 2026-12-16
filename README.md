# nexhand-mobile

The Nexhand member app (iOS / Android) — Expo SDK 58, React Native, Expo Router, TypeScript.

- Product & architecture: [`../nexhand-docs/SPEC.md`](../nexhand-docs/SPEC.md)
- API contracts: [`../nexhand-docs/API-M0.md`](../nexhand-docs/API-M0.md),
  [`../nexhand-docs/API-M1.md`](../nexhand-docs/API-M1.md) (M1a); M1b endpoints are in nexhand-api's
  `openapi.json` (authoritative) and the handler docs in `chat.rs`, `notifications.rs`, `realtime.rs`, `momo.rs`

## What's in M0

| Area | Status |
|---|---|
| Phone + SMS OTP login (`login` modal: phone → code) | ✅ |
| Session in secure storage, refresh-and-retry on 401 (rotating refresh tokens, single in-flight refresh) | ✅ |
| Tabs: Discover · Map · Sell · Messages · Profile | ✅ ("Orders & Chat" is the Messages tab until orders arrive in M2) |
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
  components/           # ui, common (states, chips, badges), item-card, item-feed, item-form, picker,
                        # search-header, chat-bits, login-prompt, notification-bell,
                        # area-map / items-map / location-picker (+ .web.tsx)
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
    browse.tsx          # shared search text + filters
    favorites.tsx       # saved item ids
    upload.ts           # compress + presigned uploads (size_bytes, progress)
    clusters.ts         # supercluster helpers for the map
    location.ts         # expo-location + Kigali bounds
    dialog.ts           # alerts/confirms that also work on web
    errors.ts format.ts phone.ts config.ts
```

## Known gaps

- Orders / checkout are M2; an accepted offer is shown as the agreed price but can't be paid yet.
- Push needs an EAS projectId and a development build on a real phone (see above); not exercised end to end.
- `telerivet` and `momo_openapi` payment screens were written against the contract but not run live (the dev API
  uses the `mock` provider).
- Reporting a message is a long press on the message (no visible menu).
- Photo reorder uses ← / → buttons (no drag and drop).
- Quantity can only be set when creating; afterwards it's changed with the stock action (`PATCH /v1/items/{id}`
  ignores `quantity`).
- Android Google Maps key not configured for dev/store builds (see above).
- Kinyarwanda strings for M1a and M1b are a first draft and need native-speaker review.

The native `ios/` and `android/` folders are generated (Continuous Native Generation) — configure native
behaviour in `app.json`. Bundle id / package: `rw.nexhand.app` (placeholder until the brand/domain is final).
