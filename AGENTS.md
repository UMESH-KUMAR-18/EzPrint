# EzPrint — Project Engineering, UI/UX & Motion Standards

This file is the persistent project rulebook for **EzPrint** (on-demand PDF printing & 24-hour doorstep delivery). Follow these standards across all future frontend and backend development.

---

## 1. Product Vision & Target Audience

- **Core Promise:** Strict **24-hour delivery SLA** with dynamic PostgreSQL pin-code gating.
- **Target Audience:** **Gen-Z & college students** plus fast-moving young professionals.
- **Experience Benchmark:** Match the speed, tactile polish, and effortless single-thumb ergonomics of **Zepto, Blinkit, and Swiggy**—modern, bold, crisp, zero clutter, and instant visual feedback.

---

## 2. Single Source of Truth (Mandatory in Code)

- **Always import design tokens** from `frontend/src/constants/designTokens.ts` (`Palette`, `Fonts`, `Space`, `Radii`, `Typography`, `Elevation`, `Motion`, `HapticsPolicy`, `Layout`).
- **Never hardcode** raw hex colors, arbitrary spacing, border radii, or spring constants directly inside components or screens.
- **Light and dark themes:** in components read colours with `useTheme()` and build styles with `createStyles()` (`frontend/src/context/ThemeContext.tsx`). Never import a fixed palette, except for brand artwork that looks the same in both themes (`LightPalette`). Use `Palette.primaryInk` for indigo text and icons, and `Palette.primary` only for indigo fills.
- Keep `frontend/src/constants/theme.ts` aligned with `designTokens.ts`.
- **Before building or changing any UI, read and follow [`UI_GUIDELINES.md`](UI_GUIDELINES.md)** (typography, colour ratios, screen-fit rules, copy & trust, pre-ship checklist).

---

## 3. Finalized Color Palette — "Swiggy Cobalt"

| Token | Hex | Strict Usage Rule |
| :--- | :--- | :--- |
| `Palette.canvas` | `#F4F6FB` | Main light-mode app background (keeps PDFs & cards razor sharp). |
| `Palette.surface` | `#FFFFFF` | Cards, sticky bars, and slide-up bottom sheets. |
| `Palette.border` | `#DCE3F5` | Crisp `1px` card borders (prefer clean borders over heavy shadows). |
| `Palette.primary` | `#3730A3` | Electric Indigo for hero cards, headers, and active brand accents. |
| `Palette.primaryBright` | `#4F46E5` | Focus rings, active icons, interactive links. |
| `Palette.primarySoft` | `#EEF2FF` | Selected print-option pills and soft highlight chips. |
| `Palette.cta` | `#EA580C` | Warm Coral **exclusively** for high-priority conversion CTAs (*"Pay via UPI"*, *"Upload PDF"*, *"Checkout"*). |
| `Palette.slaSuccess` | `#059669` | **Strictly reserved** for *"24-Hour SLA Active"*, verified pin codes, and completed milestones. |
| `Palette.printingAmber` | `#D97706` | Active printing / in-progress order badges. |
| `Palette.error` | `#DC2626` | Unsupported pin codes, upload errors, and destructive alerts. |
| `Palette.textPrimary` | `#1E1B4B` | Primary headings, prices, and high-emphasis copy. |
| `Palette.textMuted` | `#64748B` | Subtitles, helper captions, and metadata. |

---

## 4. Required & Recommended Frontend Libraries (Expo Go Compatible)

Keep all UI dependencies compatible with **Expo Go** (no custom native-only code that breaks QR preview unless explicitly requested):

- **Installed in `frontend/`:**
  - `react-native-reanimated` — Mandatory for 60fps UI-thread animations (`useSharedValue`, `useAnimatedStyle`, `withSpring`).
  - `react-native-gesture-handler` — Smooth swipeable sheets and tactile press gestures.
  - `expo-router`, `expo-constants`, `expo-device`, `react-native-safe-area-context`.
- **Authentication & Secure Storage (Expo Go Compatible):**
  - `expo-auth-session`, `expo-web-browser`, `expo-crypto` — 1-Tap Google OAuth login inside Expo Go (swap or augment with `@react-native-google-signin/google-signin` only for custom EAS production builds).
  - `expo-secure-store` — Encrypted storage for FastAPI JWT access & 90-day refresh tokens.
- **Standard UI / UX Stack to Install & Use as Screens Are Built:**
  - `lucide-react-native` (+ `react-native-svg`) — Uniform, crisp stroke icons across all screens.
  - `expo-haptics` — Tactile micro-feedback on every key interaction.
  - `@gorhom/bottom-sheet` — Swiggy/Zepto slide-up sheets for pin-code checking, address selection, and UPI checkout.
  - `expo-document-picker` — One-tap PDF selection from Files, WhatsApp, and Drive.
  - `lottie-react-native` — Expressive printing & delivery state animations for Gen-Z delight.
  - `nativewind` (optional, if adopting utility classes alongside `designTokens.ts`).

---

## 5. UX, Tactile & 60fps Motion Rules

1. **Zepto/Blinkit Location & 24h SLA Header:**
   - Pin a compact sticky header showing the active pin code + pulsing `Palette.slaSuccess` indicator (`24-HR SLA ACTIVE`). Tapping it opens a bottom sheet to switch/verify pin codes.
   - Unsupported pin codes must show a friendly *"Expanding here soon"* state, never a harsh dead-end.

2. **Swiggy Sticky Cart / Price Bar (One-Thumb Ergonomics):**
   - Print configuration screens must pin a sticky bottom summary bar (`Layout.stickyCheckoutBarHeight`) displaying live price, page count, print mode, and the `Palette.cta` primary action button.
   - Use **pill toggles and steppers** (`B&W / Color`, `Single / Double-sided`, `+ / -` copies) instead of dropdowns.

3. **Bottom Sheets Over Multi-Page Forms:**
   - Use slide-up bottom sheets (`Motion.sheetSpring`) for pin-code entry, address confirmation, and native UPI intent checkout (`GPay`, `PhonePe`, `Paytm`) so checkout takes minimal taps.

4. **60fps Motion & Micro-Interactions:**
   - Run interactive animations exclusively on the Reanimated UI thread (`Motion.snappySpring` / `Motion.sheetSpring`).
   - Primary buttons and selectable cards must scale cleanly on press (`Motion.pressScale = 0.97`) with smooth spring release.

5. **Tactile Feel (`expo-haptics` Mandatory):**
   - Follow `HapticsPolicy`: `Light` on pill toggles, `Selection` on copy steppers, `Medium` on primary CTAs, `NotificationSuccess` on UPI payment & order placement, `NotificationError` on unsupported pin code.

6. **Shimmer Skeletons Over Spinners:**
   - Never block full screens with generic spinning wheels during data loads or pin-code checks. Render layout-matched shimmer skeleton cards (`Palette.skeletonBase` -> `Palette.skeletonHighlight`, `Motion.shimmerDurationMs = 1300`).

7. **Typography & Tabular Numbers:**
   - Always apply `Typography.tabularNums` (`fontVariant: ['tabular-nums']`) to prices (`₹`), page counts, and 24-hour SLA countdown timers so digits never jitter during live updates.
   - Minimum touch target size: `44x44` (`Layout.minTouchTarget`).

---

## 6. Backend & Local Dev Architecture Rules

- **Environment & Secrets:** Keep local credentials in root `.env` (never commit `.env`).
- **PostgreSQL Connection:** Always use `backend/app/core/db_setting.py` (`engine`, `SessionLocal`, `Base`, `get_db`) and `backend/app/core/config.py`.
- **Direct-to-Cloud PDFs:** Never route PDF binary uploads through FastAPI memory; use pre-signed object storage URLs.
- **Mobile Testing:** Always keep FastAPI CORS and `--host 0.0.0.0` intact so physical devices running **Expo Go** via `start.sh` can connect over LAN.

---

## 7. Authentication & Security Architecture (Zero-Cost Launch Stack)

- **Auth Engine:** Direct **FastAPI + PostgreSQL JWT Authentication** (no Firebase Auth or paid SMS OTPs for login).
- **Primary Login (1-Tap Google Sign-In):**
  - Client obtains Google ID/OAuth token via `expo-auth-session` (Expo Go) and sends it to FastAPI (`POST /api/v1/auth/google`), where the backend verifies the token signature/audience and issues FastAPI JWT access + refresh tokens.
- **Secondary Login (Email + Password + Email OTP via Resend):**
  - Signup collects Email, Password, and Confirm Password (with Show/Hide eye toggles), hashes the password securely (Argon2/bcrypt), and sends a **6-digit verification OTP via Resend** (`RESEND_API_KEY`).
  - Account activation completes only after OTP verification (`OTP_EXPIRE_MINUTES = 10`, rate-limited in Redis/PostgreSQL).
- **Account Linking & Persistence:**
  - Normalize emails to lowercase and link Google Sign-In and Email+Password accounts by verified email in PostgreSQL so users never get duplicate profiles.
  - Store long-lived refresh tokens (e.g., 90 days) in `expo-secure-store` so students stay logged in effortlessly.
- **Guest-First Conversion Flow:**
  - Allow students to verify pin-code serviceability, upload PDFs, and preview dynamic pricing before prompting login; trigger authentication smoothly right before UPI checkout.
  - Collect the delivery contact phone number inside the **Delivery Address bottom sheet** rather than gating signup behind paid SMS OTPs.
