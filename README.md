# nexhand-mobile

The Nexhand member app (iOS / Android) — Expo SDK 58, React Native, Expo Router, TypeScript.

- Product & architecture: [`../nexhand-docs/SPEC.md`](../nexhand-docs/SPEC.md)
- API contracts: [`../nexhand-docs/API-M0.md`](../nexhand-docs/API-M0.md),
  [`../nexhand-docs/API-M1.md`](../nexhand-docs/API-M1.md) (M1a)

## What's in M0

| Area | Status |
|---|---|
| Phone + SMS OTP login (`(auth)/phone` → `(auth)/code`) | ✅ |
| Session in secure storage, refresh-and-retry on 401 (rotating refresh tokens, single in-flight refresh) | ✅ |
| Tabs: Discover · Map · Sell · Orders · Profile | ✅ (Orders is a placeholder until M1b) |
| Profile: name, language, avatar upload (compressed to 512 px, presigned PUT with `size_bytes`), log out | ✅ |
| English + Kinyarwanda (device locale, then the user's saved locale) | ✅ (Kinyarwanda needs native review) |

## What's in M1a (member listings)

Browsing reads **Meilisearch directly** (`src/lib/search.ts`); everything behind login goes through the API.

| Area | Where |
|---|---|
| **Discover:** search bar, item feed (photo, price, sector, condition, negotiable, boosted badge), category chips, infinite scroll, pull to refresh, empty/error states | `(tabs)/index.tsx`, `components/item-feed.tsx` |
| **Filters sheet:** sort (boosted & newest / price / nearest), price range, condition, sector, negotiable, near me (expo-location → `_geoRadius` + `_geoPoint` sort). Shared by Discover, category pages and the Map | `filters.tsx`, `lib/browse.tsx` |
| **Category page** with subcategory chips | `category/[id].tsx` |
| **Item page** (Meili `id = "…"`): photo carousel, details, seller card → seller's items, approximate-area map (400 m circle, never a pin), Save, Share (deep link `nexhand://item/<id>`), Report, "Chat — coming soon" | `item/[id].tsx`, `seller/[id].tsx` |
| **Map tab:** `react-native-maps`, items in the visible region (`_geoBoundingBox`, ≤ 500), supercluster clustering, same filters, tap → item. **Web:** list fallback | `components/items-map(.web).tsx`, `lib/clusters.ts` |
| **Sell (camera-first):** camera / library, resize to ≤ 1600 px JPEG (expo-image-manipulator) before upload, up to 10 photos with reorder/remove, per-photo progress and retry; all item fields; location from GPS or a map pin (Kigali only) + sector picker; short prohibited list → full list. Save draft → quote → Publish | `(tabs)/sell.tsx`, `components/item-form.tsx`, `lib/upload.ts`, `prohibited.tsx` |
| **Payment screen:** amount, reference code (copy), manual MoMo steps with a **Dial** button (`tel:` with `#` → `%23`) and transaction-id form, mock **"Simulate payment"** (dev only), polling every 3 s, confirmed / rejected (reason) / failed / expired → Try again | `payment/[id].tsx` |
| **Profile → My listings** by status with actions: edit (`band_upgrade_required` → band-upgrade payment), publish / pay, renew, boost (options from `GET /v1/pricing`), stock, mark sold, delete draft / archive. Handles `in_review`, `photos_required`, `profile_incomplete` | `listings/`, `listings/edit/[id].tsx` |
| **Profile → Saved** and **Payments** history | `saved.tsx`, `payments.tsx`, `lib/favorites.tsx` |
| **Report** sheet (reasons from the contract, `409 already_reported`) | `report.tsx` |

API types are generated from the OpenAPI document: `npm run gen:api` (reads `../nexhand-api/openapi.json`,
or `OPENAPI_SOURCE`) writes `src/lib/api-schema.d.ts`; `src/lib/types.ts` narrows the string enums. The generator
runs through `npx openapi-typescript@7.13.0` because its peer range (TypeScript 5) conflicts with SDK 58's TypeScript.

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
4. Log in with any Rwandan number (e.g. `0788123456`). In development the API returns the code
   (`dev_code`), and the code screen shows it. Publishing needs a name on your profile.
5. Web (`npx expo start --web`) must run on **port 8081**: the API's development CORS only allows that origin.
   Open `http://localhost:8081/phone` to log in.

### Device testing notes

- **Expo Go** includes react-native-maps, expo-location, expo-image-manipulator and expo-image-picker, so the whole
  app runs in Expo Go (SDK 58). iOS uses Apple Maps (no key).
- **Android dev/store builds** need a Google Maps API key for react-native-maps (`android.config.googleMaps.apiKey`
  via `app.config.js`); not configured yet. Expo Go on Android works without it.
- Camera, GPS and the USSD dialer only make sense on a real phone. On web there is no camera button (library
  only), no map (list fallback; the sell form takes lat/lng by hand) and "Dial" becomes "Copy the USSD code".
- Payments: with `PAYMENTS_PROVIDER=mock` the payment screen shows a dev-only "Simulate payment" box; with
  `manual` it shows the MoMo steps and the transaction-id form (finance confirms in the dashboard).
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
    _layout.tsx         # providers + auth gate (Stack.Protected; every signed-in route is listed there)
    (auth)/             # phone, code
    (tabs)/             # index (Discover), map, sell, orders, profile
    item/[id] seller/[id] category/[id] filters report
    listings/index listings/[id] listings/edit/[id] payment/[id] payments saved prohibited
  components/           # ui, common (states, chips, badges), item-card, item-feed, item-form, picker,
                        # search-header, photo-carousel, area-map / items-map / location-picker (+ .web.tsx)
  constants/theme.ts
  lib/
    api.ts              # typed client, refresh-and-retry
    api-schema.d.ts     # generated (npm run gen:api) — don't edit
    types.ts            # API types derived from the schema, with narrowed enums
    auth.tsx            # AuthProvider / useAuth / useUser
    storage.ts          # session in expo-secure-store
    i18n.tsx            # EN + RW dictionary
    search.ts           # Meilisearch client, filters → filter/sort, item/map queries
    listings.ts         # items, payments, pricing, favorites, reports (API)
    catalog.ts          # cached categories / sectors / pricing
    browse.tsx          # shared search text + filters
    favorites.tsx       # saved item ids
    upload.ts           # compress + presigned uploads (size_bytes, progress)
    clusters.ts         # supercluster helpers for the map
    location.ts         # expo-location + Kigali bounds
    dialog.ts           # alerts/confirms that also work on web
    errors.ts format.ts phone.ts config.ts
```

## Known gaps (M1a)

- Chat, offers and orders are M1b ("Chat — coming soon" on the item page).
- Browsing requires login (the whole app is behind the auth gate), so shared deep links open the login screen first
  for logged-out users.
- Photo reorder uses ← / → buttons (no drag and drop). Location is not snapped to a sector automatically — the seller
  picks the sector (as the contract says for M1a).
- Quantity can only be set when creating; afterwards it's changed with the stock action (`PATCH /v1/items/{id}`
  ignores `quantity`).
- Android Google Maps key not configured for dev/store builds (see above).
- Kinyarwanda strings for M1a are a first draft and need native-speaker review.

The native `ios/` and `android/` folders are generated (Continuous Native Generation) — configure native
behaviour in `app.json`. Bundle id / package: `rw.nexhand.app` (placeholder until the brand/domain is final).
