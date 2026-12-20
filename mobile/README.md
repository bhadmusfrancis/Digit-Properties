# Digit Properties — Mobile app

React Native / Expo app for [digitproperties.com](https://www.digitproperties.com). Same listings API as the web app. Navigation follows familiar real-estate apps (Explore, Search, Saved, Account).

## Run locally

```bash
cd mobile
npm install
npx expo start
```

Then open in Expo Go, an Android emulator, or an iOS simulator.

Copy `.env.example` to `.env` if you need Google / Facebook sign-in keys.

| Variable | Purpose |
|----------|---------|
| `EXPO_PUBLIC_API_URL` | API origin (default `https://www.digitproperties.com`) |
| `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` | Shows Google button; same value as web `GOOGLE_CLIENT_ID` |
| `EXPO_PUBLIC_FACEBOOK_APP_ID` | Shows Facebook button; same value as web `FACEBOOK_CLIENT_ID` |
| `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` | Google Maps on Android (native builds) |

Mobile Google/Facebook sign-in uses an HTTPS bridge on the website (`/api/auth/mobile-oauth/*`). The bridge authorizes against the provider redirect URIs already registered for web sign-in (`/api/auth/callback/google`, `/api/auth/callback/facebook`); those routes detect the app's signed `state` and deep-link back into the app, so no extra console setup is needed.

Apple Sign-In is available on iOS 13+ without extra env vars.

## Store identifiers

- **iOS bundle ID:** `com.digitproperties.app`
- **Android package:** `com.digitproperties.app`
- **Privacy Policy:** rendered in-app at Account → Privacy Policy (store metadata still uses https://www.digitproperties.com/privacy)
- **Terms:** rendered in-app at Account → Terms of Service
- **Account deletion:** in-app at Account → Delete account (App Store 5.1.1(v))

## Standalone app flows

Everything works inside the app — no screen sends the user to digitproperties.com:

- **Forgot/reset password:** `/auth/forgot-password` emails a reset link (`client: 'app'` adds `app=1`); the web reset page hands back to `digitproperties://auth/reset-password?token=…`, or the link can be pasted in-app.
- **Email verification:** signup/resend emails carry `app=1`; the verified redirect opens `digitproperties://auth/signin`.
- **Terms / Privacy / Help / About:** native screens at `/legal/terms`, `/legal/privacy`, `/support` (posts to `/api/contact` with the auth token), `/about`.
- **Links in trend articles:** digitproperties.com URLs are mapped to in-app routes; only external URLs open a browser.

## Feature parity with the web app

All dashboard features from the website exist natively in the app:

- **Offers:** `/dashboard/offers` — inbox, counter, accept, decline, withdraw, maintain (`/api/dashboard/offers`).
- **Alerts:** `/dashboard/alerts` — create/delete saved-search alerts; also reachable from Search → "Save alert" (`/api/alerts`).
- **Payments / wallet:** `/dashboard/payments` — ad-credit balance, transactions, Paystack top-up (in-app browser → `digitproperties://payment-complete`), coupon redemption, card-payment history (`/api/me/wallet`, `/api/me/payments`).
- **Plans & boost:** `/dashboard/plans` — subscription tiers via Paystack/Flutterwave; `/dashboard/boost?listingId=` — boost a listing with wallet credit or Paystack; also reachable per-listing under My listings (`/api/payments/subscription`, `/api/payments/boost`).
- **Ads:** `/dashboard/ads` + `/dashboard/ads/new` — create paid placements with media upload, availability check, wallet/gateway payment (`/api/ads`, `/api/payments/ad`). The home feed renders the `home_featured` slot via `components/HomeFeaturedSlot.tsx`.
- **Verification:** `/dashboard/apply` — verified individual / registered agent / developer request with document upload (`/api/verification/request`).
- **Profile:** editable name/DOB/address, legal-acceptance prompt (`/api/me/accept-legal`), ID upload (`/api/me/id-confirm`), liveness selfie (`/api/me/liveness`).
- **Listing import (BOT role):** `/dashboard/import` — paste WhatsApp-style text, parse, duplicate-check, create (`/api/listings/parse-from-text`, `/api/listings/check-duplicates`).
- **Listing detail:** view tracking (`POST /api/listings/[id]/view`), video gallery (`expo-video`, falls back to in-app browser on older builds), author link, make-offer, reviews, similar listings.
- **Author profiles:** `/authors/[id]` — bio, like toggle, listings, review stats.
- **Payment return:** `/payment-complete` deep-link target for Paystack/Flutterwave callbacks (`client: 'app'` in payment API bodies).
- **Admin:** `/admin/verification` (approve/reject), `/admin/ads` (moderation), `/admin/coupons`, `/admin/analytics`, `/admin/config`, `/admin/emails`, `/admin/trends` (list + editor), alongside the existing users/listings/claims screens.

## Production builds (EAS)

1. Install EAS CLI: `npm i -g eas-cli` and run `eas login`.
2. From `mobile/`: `eas init` (creates the Expo project and writes `extra.eas.projectId` into `app.json`).
3. Set the Google Maps key as an EAS environment variable (do **not** commit it to `eas.json` or `AndroidManifest.xml`):

   ```bash
   eas env:create --name EXPO_PUBLIC_GOOGLE_MAPS_API_KEY --environment preview --visibility sensitive
   eas env:create --name EXPO_PUBLIC_GOOGLE_MAPS_API_KEY --environment production --visibility sensitive
   ```

4. Android Play Store (AAB):

   ```bash
   eas build --platform android --profile production
   ```

5. iOS App Store:

   ```bash
   eas build --platform ios --profile production
   ```

6. Submit drafts:

   ```bash
   eas submit --platform android --profile production
   eas submit --platform ios --profile production
   ```

Preview APK for testers: `eas build --platform android --profile preview`.

## Over-the-air updates (EAS Update)

JS/UI changes (screens, copy, API wiring) can ship without a store review. Native changes (new permissions, splash, native modules) still need a new EAS build.

Publish from `mobile/`:

```bash
npx eas-cli update --channel production --message "Describe the change"
```

Or `npm run update:production -- --message "Describe the change"`. Testers on preview builds: `npm run update:preview -- --message "…"`.

- Channel must match the EAS build profile (`production`, `preview`, or `development`).
- `runtimeVersion` is `1.0.0`. Keep it the same until you ship a native binary that bumps it.
- Store builds that were compiled with updates **disabled** will not fetch OTA until you ship one new Play/App Store binary with this config, then later JS releases can be OTA-only.

If EAS warns that `android/` is present and will not sync `app.json`, run `npx expo prebuild --clean` once so Play/App Store binaries pick up icons, splash, and permission strings from `app.json`.

### App Store Connect checklist

- Privacy policy URL (hosted page above)
- Apple Sign-In capability (already enabled in `app.json`)
- In-app account deletion
- Encryption: `ITSAppUsesNonExemptEncryption` is `false` (standard HTTPS only)
- Screenshots: 6.7" and 6.1" iPhone, plus iPad if you keep `supportsTablet`
- Age rating: typically 4+ unless you enable user-generated chat

### Play Console checklist

- Upload the **AAB** from the production profile (not the preview APK)
- Data safety form: account data, location (optional, listing pin), photos (listing upload)
- Privacy policy URL
- Feature graphic 1024×500 and phone screenshots
- Content rating questionnaire

Bump `expo.version` in `app.json` for each store release. Also bump `ios.buildNumber` and `android.versionCode`.

Store screenshots from the Pixel 7 emulator are in `store/screenshots/` (1080×2400 PNG).
