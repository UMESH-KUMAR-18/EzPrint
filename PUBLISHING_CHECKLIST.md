# EzPrint — Before You Publish

Work through this list before releasing EzPrint to the Play Store / App Store or opening it to real customers. Setting names refer to the root `.env` (backend) and `EXPO_PUBLIC_*` variables (app).

---

## Services and what they cost

Free-tier limits and prices below are from December 2026 and change often. Check each provider's pricing page before launch.

### Can bill you today

| Service | Used for | Free tier | When you go over |
| :--- | :--- | :--- | :--- |
| **Resend** (`RESEND_API_KEY`) | 6-digit signup codes by email | ~3,000 emails/month, 100/day | Emails stop sending until you upgrade (~$20/month for 50,000) |

### Free (no bill expected)

| Service | Used for | Notes |
| :--- | :--- | :--- |
| Google Sign-In | 1-tap login | No per-login charge |
| UPI to your own UPI ID (`MERCHANT_UPI_ID`) | Customer payments | No fee on UPI; you verify payments in the admin panel |
| Apple Maps (iPhone) | Delivery pin on the map | No key needed |
| Google Maps SDK for Android | Delivery pin on the map | Free for mobile apps, but needs a key with billing switched on (see section 1) |
| Phone's built-in geocoder (`expo-location`) | Turning the pin into an address | Free; don't enable Google's paid Geocoding/Places APIs |
| OpenStreetMap tiles + Leaflet (unpkg CDN) | Admin panel map | Free for light admin use; keep the attribution |
| Expo Go | Testing on your phone | Free |

Configured but **not used by any code**: `REDIS_URL` (Redis) and `FIREBASE_PROJECT_ID` (Firebase). They cost nothing; you don't need to set them up.

### Paid at launch (free today only because they run on your PC)

| Need | Today | Options at launch | Free tier | Rough cost after |
| :--- | :--- | :--- | :--- | :--- |
| **Backend hosting** (FastAPI) | Your computer | Render, Railway, Fly.io, or a small VPS | Small; free servers usually sleep or have limits | ~$5–7/month for always-on |
| **PostgreSQL database** | `localhost` | Neon, Supabase, or your host's Postgres | ~0.5 GB | ~$19–25/month |
| **File storage** (PDFs, photos, banners) | Disk (`backend/media`), because `CLOUD_STORAGE_BUCKET` is empty | Cloudflare R2 (any S3-compatible store works) | 10 GB, no download fees | ~$0.015 per GB a month. Files are deleted after delivery, so usage stays low |
| **Payment gateway** (optional) | None (`UPI_WEBHOOK_SECRET` empty) | Razorpay, Cashfree, etc. | None | Fee per transaction. Only needed for automatic payment confirmation |
| **App builds** (Expo EAS) | Not used yet | EAS Build | ~30 builds/month | ~$19/month for more |
| **Google Play** | — | — | — | $25 one-time |
| **Apple App Store** | — | — | — | $99/year |

### Expected monthly cost

- **Today:** $0. Only Resend can charge, and only past ~3,000 emails a month.
- **Small launch:** about **$0–10/month** (free tiers plus a cheap always-on server), plus the store fees.
- **Growing:** add ~$20/month for Resend and ~$20–25/month for the database once you outgrow their free tiers.

### Avoid surprise bills

- [ ] Google Cloud: budget with email alerts (see section 1).
- [ ] Resend: watch the usage page; you get an email near the limit.
- [ ] Hosting, database and R2: switch on usage or spend alerts wherever the provider offers them.
- [ ] Review all usage dashboards once a month after launch.

---

## 1. Google Maps key (Android) — protect your bill

The in-app map is free on Android and iPhone, but a published Android build needs **your own** Google Maps key (Expo Go uses Expo's key, so you don't need one while testing). iPhone uses Apple Maps and needs no key.

- [ ] In [Google Cloud Console](https://console.cloud.google.com/), create a project and a billing account (a card is required even though the mobile map is free).
- [ ] Enable **only** "Maps SDK for Android".
- [ ] Create an API key and restrict it:
  - **API restriction:** Maps SDK for Android only. Then a leaked key can't be used for paid services.
  - **App restriction:** Android apps → package `com.ezprint.app` + the **SHA-1 of the Play app signing key** (Play Console → App integrity → App signing). A wrong SHA-1 shows a blank map in the store build even though Expo Go works.
- [ ] **Billing → Budgets & alerts:** add a budget (e.g. ₹100/month) with email alerts at 50% / 90% / 100%.
- [ ] Add the key to the build via the `react-native-maps` config plugin (`androidGoogleMapsApiKey`). Use `app.config.js` + an EAS secret, since `app.json` can't read environment variables.
- [ ] Do **not** enable Places, Geocoding or Directions APIs unless you decide to pay for them. The app uses the phone's free built-in address lookup instead.

## 2. Delivery areas (admin panel → Service areas)

- [ ] Set your **shop location** on the map.
- [ ] Add at least one **live** delivery area (circle or drawn shape). Without one, nobody can order.
- [ ] Use **Test a spot** on a few real addresses near the edges.
- [ ] Know where the **Accepting orders** switch is (pause when the printer is down or on holidays) and write a friendly pause message.
- [ ] The admin map uses free OpenStreetMap tiles. Keep the attribution line visible. This is fine for a small admin team; if usage grows a lot, switch to a provider's free tier.

## 3. Email (signup codes)

- [ ] Verify your domain at [resend.com/domains](https://resend.com/domains). In test mode Resend only delivers to the account owner's email.
- [ ] Set `RESEND_API_KEY` and `EMAIL_FROM=EzPrint <no-reply@yourdomain.com>`.
- [ ] Sign up with a fresh email and confirm the code arrives (check spam too).

## 4. File storage (customer PDFs and photos)

- [ ] Create a Cloudflare R2 bucket (10 GB free, no download fees) and set `CLOUD_STORAGE_BUCKET`, `CLOUD_STORAGE_ENDPOINT`, `CLOUD_STORAGE_REGION=auto`, `CLOUD_STORAGE_ACCESS_KEY`, `CLOUD_STORAGE_SECRET_KEY`.
- [ ] Add a bucket CORS rule allowing `PUT` from the app (uploads go straight to storage, never through the server).
- [ ] Add a lifecycle rule to delete order files after a set time (e.g. 30 days), and say so in your privacy policy.
- [ ] Banners should go in a **separate public** bucket/prefix (`CLOUD_STORAGE_PUBLIC_URL`). Customer files must stay private.
- [ ] `MAX_UPLOAD_MB` matches what the Help screen promises.

## 5. Payments

- [ ] `MERCHANT_UPI_ID` and `MERCHANT_NAME` are your real business UPI details.
- [ ] Place a ₹1 test order and pay it from a real UPI app.
- [ ] Cashfree switched to Production: follow [PAYMENT_INTEGRATION.md](PAYMENT_INTEGRATION.md), section 6. The UPI settings above are only used while Cashfree is off.

## 6. Sign-in

- [ ] Google OAuth client IDs created for Android, iOS and Web, with the release SHA-1 on the Android client: `GOOGLE_*_CLIENT_ID` (backend) and `EXPO_PUBLIC_GOOGLE_*_CLIENT_ID` (app).
- [ ] OAuth consent screen **published** (not "Testing"), with your privacy policy link.

## 7. Server security

- [ ] `APP_ENV=production`, `DEBUG=false`.
- [ ] `JWT_SECRET_KEY` is long and random (e.g. 64+ characters), never the example value.
- [ ] `CORS_ORIGINS` lists only your real domains (`*` is only for local Expo Go testing).
- [ ] Backend served over **HTTPS**; `EXPO_PUBLIC_API_URL` points to it.
- [ ] Admin accounts use strong passwords; remove anyone who shouldn't be admin (Customers page → Admin switch).
- [ ] `.env` is never committed. Keep production secrets in your host's secret settings.
- [ ] Database backups switched on (daily at least).

## 8. Store listing and privacy

- [ ] Privacy policy covers: email, name, phone, **delivery location (map pin)**, uploaded files and how long you keep them.
- [ ] Play Console **Data safety** form: location collected for delivery (not shared, not used for ads).
- [ ] Location permission text in `app.json` (`expo-location` plugin) reads well.
- [ ] Support contacts set: `SUPPORT_EMAIL`, `SUPPORT_PHONE` (digits with country code), `SUPPORT_HOURS`. They power the Help screen: `SUPPORT_PHONE` opens WhatsApp, so it must be a WhatsApp number.

## 9. Final build

- [ ] Build with EAS (`eas build`), not Expo Go, and install the build on a real Android phone.
- [ ] Test end to end on that build: sign up, add an address on the map, order, pay, track; the map shows (not blank); the "outside area" and "paused" alerts work.
- [ ] Bump `version` in `app.json` for every store release.
