# Placeholders

Image slots that aren't member photos from the API (items, avatars, storefront banners come from the API).
Each slot shows a labelled `PlaceholderArt` box in the app (`src/components/placeholder-art.tsx`, drawn in the
theme colours) and has a matching SVG here with the same label, so it's easy to find and replace.

| File | Size | Where it appears | The photo or illustration it should become |
|---|---|---|---|
| `welcome-photo.svg` | 1200×1600 | Welcome screen (`src/app/welcome.tsx`), shown once to guests on first launch | People trading at a Kigali yard sale or market, warm daylight |
| `guest-login-sheet.svg` | 1200×600 | "Log in to continue" sheet on the item page for guests (`src/components/guest-sheet.tsx`) | A buyer and seller handing over an item on a Kigali street |
| `offline-illustration.svg` | 600×450 | Offline state when Nexhand can't be reached (`OfflineState` in `src/components/states.tsx`, shown by `ErrorView` on network errors) | A friendly illustration of a phone with no signal, in brand teal |
| `empty-illustration.svg` | 480×360 | Every empty list or page (`EmptyState` in `src/components/states.tsx`, used by `EmptyView`); the box shows the screen's own icon | A calm, friendly empty-state illustration in brand teal (one shared image, or one per screen) |

## Replacing one

1. Add the real image to `assets/images/` (PNG or WebP at the size above, 2× for photos).
2. Replace the `<PlaceholderArt … file="<name>.svg" />` usage with an `Image` (`expo-image`) of the new file,
   keeping the same size and corner radius.
3. Delete the SVG here and its row in this table.
