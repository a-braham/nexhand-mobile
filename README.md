# nexhand-mobile

The Nexhand member app (iOS / Android) — Expo SDK 58, React Native, Expo Router, TypeScript.

- Product & architecture: [`../nexhand-docs/SPEC.md`](../nexhand-docs/SPEC.md)
- API contract for M0: [`../nexhand-docs/API-M0.md`](../nexhand-docs/API-M0.md)

## What's in M0

| Area | Status |
|---|---|
| Phone + SMS OTP login (`(auth)/phone` → `(auth)/code`) | ✅ |
| Session in secure storage, refresh-and-retry on 401 (rotating refresh tokens, single in-flight refresh) | ✅ |
| Tabs: Discover · Map · Sell · Orders · Profile | ✅ (Map/Sell/Orders are placeholders) |
| Discover: categories from `GET /v1/categories` | ✅ |
| Profile: name, language, avatar upload (presigned PUT), log out | ✅ |
| English + Kinyarwanda (device locale, then the user's saved locale) | ✅ (Kinyarwanda needs native review) |
| Meilisearch client + `items` document type (`src/lib/search.ts`) | ✅ (not used by screens until M1) |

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
   `nexhand-api/.env` to the LAN IP too (e.g. `http://192.168.1.20:9000`), or avatar uploads will fail on the phone.
3. Install and start:
   ```bash
   npm install
   npx expo start
   ```
4. Log in with any Rwandan number (e.g. `0788123456`). In development the API returns the code
   (`dev_code`), and the code screen shows it.

## Commands

```bash
npx expo start          # dev server
npx expo lint           # lint
npx tsc --noEmit        # typecheck
npx expo-doctor         # dependency / config checks
npx expo install <pkg>  # add Expo/RN dependencies (never plain npm install for those)
```

## Layout

```
src/
  app/
    _layout.tsx         # providers + auth gate (Stack.Protected)
    (auth)/phone.tsx    # enter phone → POST /v1/auth/otp/request
    (auth)/code.tsx     # enter code  → POST /v1/auth/otp/verify
    (tabs)/             # index (Discover), map, sell, orders, profile
  components/           # ui.tsx, placeholder.tsx
  constants/theme.ts
  lib/
    api.ts              # typed client, refresh-and-retry
    auth.tsx            # AuthProvider / useAuth / useUser
    storage.ts          # session in expo-secure-store
    i18n.tsx            # EN + RW dictionary
    search.ts           # Meilisearch client + ItemDocument
    upload.ts           # presigned uploads
    phone.ts            # Rwanda phone normalisation
    types.ts            # API types (mirror API-M0.md)
```

The native `ios/` and `android/` folders are generated (Continuous Native Generation) — configure native
behaviour in `app.json`. Bundle id / package: `rw.nexhand.app` (placeholder until the brand/domain is final).
