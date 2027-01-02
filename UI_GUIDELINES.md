# EzPrint — UI Design Prompt & Guidelines

> **For any AI or developer building EzPrint screens.** Read this file before you write or change UI.
> It turns "make it look premium and trustworthy" into concrete, checkable rules. Values come from
> `frontend/src/constants/designTokens.ts`, the single source of truth. Never hardcode them.

---

## 0. The prompt (keep this in mind on every screen)

```text
You are designing EzPrint, an Indian on-demand printing app (24-hour doorstep delivery) for students
and young professionals. The UI must feel as fast and effortless as Swiggy, Blinkit and Zepto, and as
trustworthy as a payments app. People hand us their documents and pay us money: every screen must
look calm, precise and honest, never loud, cluttered or "template-y".

- One job per screen and one primary action, placed in the thumb zone (bottom third).
- Neutral surfaces (white cards on a cool off-white canvas); colour is reserved for meaning and action.
- Figtree only, via `Typography.*` / `Fonts.*` tokens. Clear hierarchy, sentence case.
- Auth and short forms fit one screen without scrolling. Split long forms into steps.
- Show exactly what things cost, what happens next and how long it takes. Never fake trust signals.
- Every tap gets feedback: press-scale, haptic, then a loading, success or error state.
- Use shimmer skeletons for loading, friendly empty states, and errors that say how to fix them.
```

---

## 1. What we learned from market leaders

| | Verified (official source) | Observed patterns (not an official spec) |
|---|---|---|
| **Swiggy** | Typeface **Gilroy** (10 weights, Thin → Heavy). Palette: **Swiggy Orange `#FF5200`** leads, supported by **Salt `#FFEDE3`** and **White**, "maximum orange followed by Salt & White". Headline leading = size × **1.1**, body leading = size × **1.4**. Headline ExtraBold, subhead Medium, body Light/Regular, **sentence case**, left-aligned copy. "Maintain contrast while using colours for buttons and CTAs." | Sticky cart bar, bottom-sheet flows, bold section headers, generous food imagery on neutral cards. |
| **Blinkit** | No public typography or colour spec. | Single-field "Log in or sign up" screen, then OTP: no separate sign-up form. Neutral white product cards where the imagery supplies the colour. A single high-contrast "Add" action. Squircle (continuous) corners. |
| **Zepto** | No public typeface or hex values published. | Purple brand ground with a high-energy accent, a dense but tidy grid, a strong delivery-time promise at the top. |

**What we adopt:** one dominant brand colour plus neutrals; colour only for actions and status; heavy
weights for headlines and regular weights for body; tight headline leading; sentence case;
identifier-first login; neutral cards; sticky bottom actions; the delivery promise always visible.

**What we never copy:** their fonts (Gilroy and Blinkit's Okra are commercial/proprietary), logos, brand
colours, illustrations or screens. We match Blinkit's *type sizes and feel* with a free face instead.
EzPrint has its own identity: the **"Swiggy Cobalt"** palette, Figtree, and the EzPrint "e" logo.

Sources: Swiggy brand book (swiggy.com/corporate, 2026); Blinkit engineering blog (squircle corners).

---

## 2. Typography

- **Font:** Figtree (`@expo-google-fonts/figtree`, SIL OFL), loaded in `app/_layout.tsx`.
  The closest free match to Blinkit's Okra: friendly geometric sans, double-storey "a", single-storey "g".
  The scale below mirrors Blinkit's sizes (section headers 20, card titles 16, body 15, small print 13).
- **Weights:** use `Fonts.regular | medium | semibold | bold | extrabold`.
  **Never set `fontWeight`** on text that uses these families: Android renders a smeared fake bold.
- **Scale** (`Typography.*`, 8pt rhythm):

| Token | Size / line | Weight | Use |
|---|---|---|---|
| `amount` | 40 / 46 | ExtraBold, −1.2, tabular | The amount on the payment screen only |
| `jumbo` | 36 / 40 | ExtraBold, −1.1 | Faded sign-off at the bottom of home only |
| `display` | 30 / 34 | ExtraBold, −0.8 | Hero headline (auth, splash) |
| `heroTitle` | 24 / 29 | ExtraBold | Screen title, greeting hero |
| `title` | 20 / 25 | ExtraBold | Featured card title, sheet title |
| `price` | 22 / 26 | ExtraBold, tabular | Totals in sticky bars |
| `sectionTitle` | 20 / 25 | Bold | Section headers |
| `cardTitle` | 16 / 21 | Bold | Card and list-row titles |
| `button` | 16 / 20 | Bold | All button labels |
| `buttonSm` | 14 / 18 | Bold | Compact (`size="md"`) button labels |
| `body` / `bodyStrong` | 15 / 22 | Medium / SemiBold | Paragraphs, bills, inputs (15px for comfortable reading) |
| `label` | 13 / 18 | SemiBold | Field labels, inline errors |
| `caption` | 13 / 17 | SemiBold | Metadata, helper text |
| `micro` | 11 / 14 | Bold, +0.6, CAPS | Status badges and eyebrow labels only |

- **Minimum size is 11px.** Nothing smaller, ever.
- At most **2 weights and 2 sizes per component.** Hierarchy comes from size and weight, not colour.
- **Sentence case** for titles, buttons, field labels and card headings ("Email address", "Bill details",
  not "EMAIL ADDRESS", "BILL DETAILS"). CAPS are allowed only in `micro` status badges, the "24-HR SLA ACTIVE"
  indicator and "STEP 1" eyebrows. Card headings use `CardLabel`.
- **Never override a token's `fontSize`.** If a size is missing, add a token here and in `designTokens.ts`.
- **Numbers:** prices (₹), page counts, copies, OTP digits and countdowns use `Typography.tabularNums`.
- Headlines use tight leading (≈1.15×) and negative tracking; body text uses ≈1.4×. Don't override line heights.

---

## 3. Colour: the "Swiggy Cobalt" rules

Proportions: **~70% neutral** (canvas `#F4F6FB` + white surfaces), **~20% ink** (indigo text),
**≤10% accent**. If a screen looks colourful, it's wrong.

| Colour | Token | The only places it may appear |
|---|---|---|
| Electric Indigo | `primary` / `primaryBright` | Brand hero, active tab, selected state, links, focus ring, non-commerce primary buttons (auth "Continue") |
| Indigo tint | `primarySoft` | Selected pills, icon chips, the featured card, trust strip |
| Warm Coral | `cta` | **Conversion CTAs only:** Upload PDF, Checkout, Place order, Pay via UPI. One per screen. |
| Emerald | `slaSuccess` | **Only** "24-hr SLA active", verified pin code, delivered or completed |
| Amber | `printingAmber` | In-progress or printing badges |
| Red | `error` | Errors, destructive actions, unsupported pin code |
| Ink | `textPrimary` / `textSecondary` / `textMuted` | All text. Muted text must still read clearly on white. |

- Service tiles are **white cards**. A service's accent colour appears only on its small icon chip.
  Never use full-bleed rainbow tiles.
- No gradients except the brand heroes (home `GreetingHero`, the auth screen, the launch splash) and banner image
  shades. Profile, payment and delivery notices are white cards.
- Translucent overlays on indigo use `onBrandGlass` / `onBrandBorder`. Never write a raw `rgba()` in components.

---

## 4. Layout, spacing & shape

- **8pt grid** (`Space.*`). Screen padding `Layout.screenPadding` (16). Gaps between cards: 12. Between sections: 20–24.
- **Corners:** cards `Radii.lg` (18), buttons and inputs `Radii.md` (14), sheets `Radii.sheet` (26), pills `Radii.pill`.
  Use one radius family per screen.
- **Height:** buttons and inputs share `Layout.buttonHeight` (52), so stacked forms line up. Touch targets are ≥ 44×44.
- **Depth:** a 1px `border` is preferred over shadows. Use `Elevation.card` for cards and `Elevation.floating`
  only for things that float (tab bar, sheets, hero art). Never stack heavy shadows.
- **Thumb zone:** the primary action sits at the bottom (sticky bar or the end of the form). Back and close go top-left.
- **Width:** cap content at ~520px (forms) or `Layout.maxContentWidth` so tablets and web don't stretch.

---

## 5. Screens must fit (scroll is a safety net, not a layout)

| Screen type | Rule |
|---|---|
| **Login / sign-up / OTP** | **No scrolling** on phones ≥ 640dp tall with the keyboard closed. The brand hero is flexible (`flex: 1`) and steps down (full → headline → logo → hidden) as space shrinks, for example when the keyboard opens. A scroll fallback turns on only if the form itself can't fit. |
| **Sign-up** | Never one long form. **Identifier-first:** email → (existing) password, or (new) password + confirm → 6-digit OTP. Show "Step x of y". **Max 3 inputs per step.** |
| **Bottom sheets** | Size to content, max 90% of the screen height. If a sheet needs more than ~4 fields, it should be a screen. |
| **Configure / checkout** | Content may scroll, but the price and primary action live in the sticky bottom bar (`Layout.stickyCheckoutBarHeight`), always visible. |
| **Feeds (home, history)** | Natural scrolling is fine. Put the most important thing (active order, delivery promise) above the fold. |
| **Home catalogue** | Order: greeting hero (indigo gradient card, `GreetingHero`) → active order (or "Print it again") → featured service → compact 3-column tiles grouped by `category` ("Everyday prints", "For shops & restaurants") → banner coverflow (`BannerCarousel`) → how it works → 3-column trust strip (`TrustStrip`: safe & secure · fast delivery · live cheapest price) → faded sign-off (`Signoff`). Home shows **only services the server flags `show_on_home`**; tiles show icon, name and the server's `price_from` ("from ₹8"). Promotions never sit above the catalogue. |
| **Uploads** | Every file shows what was really uploaded: photos from the device, PDF and Word pages rendered by our server (`UploadedFiles`, `FilePreviewModal`). Never show an invented thumbnail. Each file offers preview, replace and remove. |
| **Cart** | `app/cart.tsx` is cart and checkout in one: items → add another service → address → one bill → "Place order". A service screen's main button is always "Add to cart" and shows that service's own price ("plus delivery"); delivery is charged once, in the cart. `CartBar` floats above the tab bar on Home and Services while the cart has items. Prices always come from `POST /cart/quote`, never from the app. |
| **Order tracking** | `OrderTimeline`: icons on one connected line, driven only by `order.status` and `status_history`. Never add a stage the backend doesn't record. |
| **Services tab** | The full catalogue (`app/(tabs)/services.tsx`): every active service as the same compact tiles home uses (`TileRows` from `components/home/ServiceGrid`), grouped by `category`, with a pinned search bar. No filter chips and no subtitle. A new service is added here automatically and only reaches home if its definition sets `show_on_home: True` (backend `catalog.py`). |

Keyboard: use a `KeyboardAvoidingView` and keep the focused field and the primary button visible.
`returnKeyType` moves to the next field or submits. Use `autoComplete` / `textContentType` so password managers and OTP autofill work.

---

## 6. Components (use these; don't reinvent them)

- **Button** (`components/ui/Button`): `cta` (coral, conversion only), `brand` (indigo), `secondary` (white + border),
  `ghost` (indigo tint), `danger`. Labels are verbs in sentence case ("Send verification code", "Pay ₹93 via UPI").
  Loading = an inline spinner plus a disabled state. Never block the whole screen.
- **TextField:** label above in sentence case, 52px field, helper or error below. Errors say how to fix the problem
  ("Use at least 8 characters."). Password fields have an eye toggle.
- **Cards:** `Card` from `components/ui/Common` (white, `Elevation.card` = 1px border + faint shadow, 16px padding,
  `Radii.lg`). A custom card style spreads `...Elevation.card` instead of re-declaring a border. Tappable cards
  scale on press (`Motion.pressScale`). Headings inside cards use `CardLabel`; option chips use `ChipList`.
- **Sticky bar:** `StickyBar` (price left, one action right). Never re-declare the bar per screen.
- **Bill:** `BillSummary` (`components/order/BillSummary`) at checkout and on the order page. Free delivery and
  savings read "Free" / "−₹X" in indigo, never emerald.
- **Pills and steppers** for options. No dropdowns for choices with 2–5 values.
- **Bottom sheets** for pin code, address, payment confirmation and edit forms.
- **Loading:** shimmer `Skeleton`s matching the final layout. No full-screen spinners.
- **Empty states:** `EmptyState`: icon + one-line title + one helpful sentence + one action.
- **Failed loads:** `ErrorState`: what happened + how to fix it + "Try again". A screen whose data failed to load
  must never sit on a skeleton forever, and an empty list must never stand in for an error ("No orders yet").
- **Toasts** for background confirmations ("Address saved"). Use an inline `ErrorNote` (from `Common`) for errors the user must act on.

---

## 7. Motion & haptics

- All interactive motion runs on the UI thread (Reanimated), using `Motion.snappySpring` / `sheetSpring` / `gentleSpring`.
- Entrances: short fade or slide (≤ 260ms) with a small stagger (`Motion.staggerMs`). Steps slide in the direction of travel.
- Ambient motion (hero float, SLA pulse) is slow and subtle. Never bounce text or animate prices except via `AnimatedPrice`.
- The root layout sets `ReducedMotionConfig` to the system setting, so every Reanimated entrance, spring and loop
  is skipped when the phone's "reduce motion" option is on. Don't opt animations out of it.
- Haptics follow `HapticsPolicy`: light on pills, selection on steppers, medium on CTAs, success on payment or account created,
  error on validation failure.

---

## 8. Copy & trust (this is what makes it not look cheap)

- **Every claim must be literally true.** Never invent ratings, review counts, user numbers, "trusted by" logos,
  certifications, or discounts that don't exist. Trust copy must describe real product behaviour (for example,
  "Pay in your own UPI app", "Full bill before you pay").
- Show the **full price breakdown** before payment, with delivery fee and free-delivery threshold. No surprise charges.
- Always say what happens next and when ("Delivered by 6:30 PM tomorrow", "Code expires in 10 minutes").
- Tone: friendly, short, confident; Gen-Z-aware but not slangy. Use "you" and "we".
- **No emoji in UI chrome** (they render differently on every Android phone). Use lucide icons instead.
- Errors: what happened + how to fix it, never a raw server message or "Error 500".

---

## 9. Icons & imagery

- **lucide-react-native only**, stroke 2–2.6, sizes 16 / 20 / 24 (`Layout.iconSize` = 22 in tab bars).
- Icons sit in soft tinted squircle chips (`primarySoft` or the service tint) when they label a card.
- Illustrations are built from tokens (paper and document shapes, chips) or come from admin-managed banners. No clip-art or stock photos with watermarks.
- Banners: 2:1 aspect ratio, a text-safe shade at the bottom, one short headline (≤ 6 words) plus an optional CTA.

---

## 10. Accessibility

- Contrast: body text ≥ 4.5:1, large text ≥ 3:1. Never place `textMuted` on tinted backgrounds for important info.
- Every icon-only control needs an `accessibilityLabel`. Steppers use `accessibilityRole="adjustable"`.
- Don't rely on colour alone. Pair status colours with a label or icon.
- Respect font scaling: avoid fixed heights on text containers, and let rows grow.

---

## 11. "Looks cheap" anti-patterns (reject in review)

- Rainbow cards, many accent colours on one screen, or coral used for non-commerce buttons.
- ALL-CAPS labels on inputs, text under 11px, more than 2 weights in one card.
- Raw hex or `rgba()` in components, system font fallbacks (a missing `fontFamily`), `fontWeight` on brand fonts.
- Long scrolling auth forms, a separate login vs sign-up tab, more than 3 inputs in one step.
- Full-screen spinners, blank screens while loading, dead-end error states.
- Emoji as icons, mismatched icon sets, stretched or low-resolution images.
- Fake social proof, vague prices, hidden fees, buttons labelled "Submit" or "OK".
- Heavy drop shadows everywhere, mixed corner radii, content touching screen edges.

---

## 12. Pre-ship checklist (run for every new or changed screen)

1. All colours, spacing, radii, fonts and springs come from `designTokens.ts`.
2. One primary action, in the thumb zone. Coral only if it converts.
3. It fits on a 360×640 phone without unintended scrolling, and the keyboard never hides the active field or the CTA.
4. Loading = skeleton. Empty = a friendly state with an action. Error = a message with a fix.
5. Press feedback + haptic on every tappable element. Touch targets ≥ 44.
6. Prices and counts use tabular numbers. Text ≥ 11px. Sentence case.
7. Every trust or marketing claim is true today.
8. `npx tsc --noEmit` and `npx expo lint` pass.

---

## Launch & brand mark

- **Launch sequence** (`app/index.tsx`): indigo brand splash with the mark, held `Motion.brandHoldMs` (1s) →
  white screen with one muted line, "Everything you need to print, delivered at your doorstep", while the
  session restores and the catalogue prefetches (`launchLoaderMinMs`–`launchLoaderMaxMs`) → home. No spinners.
- **Logo:** a rounded tile with a bold Figtree ExtraBold "e" (white tile + indigo "e" on indigo; indigo tile +
  white "e" on light surfaces). Always use `LogoTile` from `components/ui/BrandLogo`; don't rebuild it per screen.
  The app icon (`assets/images/icon.png`, source `assets/brand/app-icon.svg`) is the same tile on indigo.


## Admin panel (EzPrint Ops, `backend/app/admin_ui/`)

The admin is a dependency-free HTML/CSS/JS app served at `/admin`. It shares the Swiggy Cobalt brand with the
customer app; the tokens live at the top of `admin.css` and mirror `designTokens.ts`.

- **Tokens only.** Colours, type sizes (`--fs-*`), weights, radii, spacing, shadows and control heights come
  from `:root` in `admin.css`. No raw hex values in rules.
- **Buttons.** `.btn-primary`/`.btn-brand` (indigo) for the main action on a page, `.btn-ghost` for secondary,
  `.btn-soft` for quiet actions, `.btn-success` only for confirming a payment, `.btn-danger` / `.btn-danger-solid`
  for destructive actions. Coral is not used for admin buttons (it is reserved for customer conversion CTAs).
- **Sentence case everywhere:** table headers, labels, section titles and badges. No uppercase transforms.
- **Real data only.** Every number comes from the API (`/admin/stats`, `/admin/orders`, ...). Never add sample
  figures, placeholder trends or estimated charts. If a chart needs data the API doesn't return, add the
  endpoint first.
- **Confirm before consequences.** Use `confirmDialog()` for anything that is hard to undo or affects money or
  access: marking a payment verified or failed, cancelling, marking delivered (files are purged), moving an
  order backwards, deleting, and granting or removing admin access. Say what will happen in plain words.
- **States.** Shimmer skeletons (`.sk`, `skeletonRows`) while loading, `emptyState()` when there is nothing to show
  (different copy for "no data yet" and "no matches"), `errorState()` with a retry button when a request fails.
- **Forms with explicit save** (services) show an "Unsaved changes" marker, a Discard button, keep Save disabled
  until something changed, and register `leaveGuard` so navigation asks first. Instant switches (banners, areas)
  save on change and roll back on error.
- **Dialogs and drawers** go through `layer()`: Escape closes the topmost one, Tab stays inside, focus returns to
  the opener, and navigating away closes them.
- **Responsive.** Below 860px the sidebar becomes a drawer with a scrim, controls grow to 44px, and tables marked
  `table.stack` turn into labelled cards (`data-label` on each `<td>`). The desktop sidebar can collapse to an
  icon rail; the choice is remembered.
- **Security.** Permission checks are enforced by the API (`require_admin`); the UI only reflects them. Customer
  files open through short-lived links from `/admin/uploads/{id}/link`; never link to storage directly.
