# EzPrint Payments (Cashfree)

How online payments work, how to test them, and how to go live. Checked against Cashfree's docs in December 2026 (API version `2026-01-01`, SDK `react-native-cashfree-pg-sdk` 2.6.1).

**Tested so far:** automated tests against a stand-in for Cashfree, simultaneous requests on PostgreSQL, and the Android JavaScript bundle.
**Not tested yet:** a real Sandbox payment and a real Android build. Complete section 5 before relying on this.

---

## 1. How it works

```text
App                         EzPrint backend                 Cashfree
 |  Pay  ------------------>  price from database
 |                            save payment row  --------->  create order
 |  <-- one-time session ---  <-------------------------    session id
 |  open UPI app (SDK) ---------------------------------->  customer pays
 |  checkout closed ------->  "what really happened?" --->  order + payments
 |                            <-------------------------    webhook (even if the app is closed)
 |  <-- paid / failed / pending
```

**The one rule:** the app and webhooks only *trigger* a check. An order becomes paid only when Cashfree's API confirms the order ID, amount, currency and status. A forged, repeated, late or out-of-order message therefore can't change the result.

| Situation | What happens |
| :--- | :--- |
| Customer taps Pay twice | The same checkout is reused |
| Payment is pending | A second payment is blocked until the first has an answer |
| App closed during payment | The webhook confirms it, and the app checks again when reopened |
| Cashfree can't be reached | Nothing changes. Webhooks get a 503 so Cashfree sends them again |
| Wrong amount or currency | Not marked paid, and flagged in the admin panel |
| Paid after cancelling, or paid twice | Recorded and flagged for refund. Never printed twice |

If all Cashfree settings are blank, the older direct UPI flow (confirmed by hand) is used. If they are incomplete or contradictory, payments switch **off**. They never fall back.

### Main files

| File | Job |
| :--- | :--- |
| `backend/app/core/cashfree.py` | Settings, API calls, webhook signatures |
| `backend/app/core/payments.py` | Start, verify, cancel, webhook and refund logic |
| `backend/app/api/v1/endpoints/payments.py` | The three endpoints below |
| `backend/app/models/payment.py` | `payments` table |
| `frontend/src/lib/cashfree.ts` | Opens the Cashfree SDK |
| `frontend/src/app/payment/[id].tsx` | Payment screen |

| Endpoint | Used by |
| :--- | :--- |
| `POST /api/v1/orders/{id}/payment/start` | App (signed-in owner only) |
| `POST /api/v1/orders/{id}/payment/verify` | App (signed-in owner only) |
| `POST /api/v1/payments/cashfree/webhook` | Cashfree (signature required) |
| `POST /api/v1/admin/orders/{id}/payment/check` | Admin panel, "Check with Cashfree" |

## 2. Database

One new table, `payments`. The backend creates it automatically on its next start; no existing table changes. Each row is one Cashfree order, and an EzPrint order can have several.

Payment statuses are `INITIATED`, `PENDING`, `SUCCESS`, `FAILED`, `USER_CANCELLED` and `REFUNDED`. They are separate from the order's printing and delivery status.

## 3. Settings (root `.env`, backend only)

| Setting | Value |
| :--- | :--- |
| `CASHFREE_ENV` | `SANDBOX` or `PRODUCTION` |
| `CASHFREE_CLIENT_ID` | App ID from the Cashfree dashboard |
| `CASHFREE_CLIENT_SECRET` | Secret key from the same page |
| `CASHFREE_API_VERSION` | `2026-01-01` |
| `CASHFREE_WEBHOOK_SECRET` | Usually **blank**. Cashfree signs webhooks with the client secret. When changing keys, put the *old* secret here for a day |

Restart the backend after a change. Its log shows `Cashfree payments: SANDBOX`, or says what is wrong.

Never put these in the `frontend` folder, in an `EXPO_PUBLIC_` variable, or in git. The backend refuses Sandbox when `APP_ENV=production`, so customers can't order with test money.

## 4. Sandbox setup

### Get test keys
1. Create an account at [merchant.cashfree.com](https://merchant.cashfree.com). Test keys don't need KYC.
2. Switch the dashboard to the **Test** environment.
3. Open **Payment Gateway → Developers → API Keys** and generate keys. Payouts keys won't work.
4. Fill in the settings above with `CASHFREE_ENV=SANDBOX`.

### Connect the webhook
Cashfree needs a public address, so use a tunnel while the backend runs on your PC:

```bash
cloudflared tunnel --url http://localhost:8000
```

In **Developers → Webhooks**, add this URL, choose the newest webhook version, and use **Test & Add Webhook**:

```text
https://<tunnel-address>/api/v1/payments/cashfree/webhook
```

Subscribe to success payment, failed payment, user dropped payment and refund. The tunnel address changes each time you restart it.

### Build the app
The Cashfree SDK is native code, so payments **don't work in Expo Go**. Everything else still does. Build a development app in the cloud (no Android Studio needed):

```bash
cd frontend
npx eas-cli@latest login
npx eas-cli@latest build --profile development --platform android
```

Install the APK, run `./start.sh`, and open the project in that app instead of Expo Go. You need a new build only when native packages change.

If the Android build fails inside the Cashfree library, try the previous version Cashfree recommends for older build tools: `npm install --save-exact react-native-cashfree-pg-sdk@2.5.2`. The SDK uses React Native's older module style, and Cashfree doesn't document support for React Native 0.88, so this first build is an important check.

## 5. Sandbox tests

Install Cashfree's [UPI simulator app](https://www.cashfree.com/docs/payments/online/mobile/misc/cashfree_upi_simulator_apk) on the same Android phone. It appears as a UPI app and lets you choose success or failure. No real money moves.

| # | Test | How | Expect | Automated |
| :-: | :--- | :--- | :--- | :-: |
| 1 | Success | Choose success in the simulator | Order confirmed | Yes |
| 2 | Failure | Choose failure | "Didn't go through", can retry | Yes |
| 3 | Customer cancels | Press Back in the checkout | "Payment not completed", can retry | Yes |
| 4 | App closed | Force-close the app, then approve | Paid by webhook | Yes |
| 5 | Stays pending | Leave the simulator open and go back | "Verifying", no second payment | Yes |
| 6 | Duplicate webhook | Resend it from the dashboard logs | No change | Yes |
| 7 | Late webhook | Stop the tunnel, pay, restart, resend | Order becomes paid | Yes |
| 8 | Double tap on Pay | Tap quickly | One checkout | Yes |
| 9 | Wrong amount | **Can't be done in Sandbox**: the amount is fixed by our server | Refused and flagged | Yes |
| 10 | Reopen the app | Close after paying, reopen the order | Correct status | Yes |

Run the automated tests from `backend`:

```bash
python -m unittest tests.test_payments_api
```

Cashfree also documents test UPI IDs such as `testsuccess@gocash` and `testfailure@gocash`. Its UPI guide says they apply only to UPI Collect, so use the simulator.

**QR codes:** the app's main button opens UPI apps. The "Use the payment page" link opens Cashfree's own page. Whether that page shows a QR code depends on Cashfree and your account, so check it during testing.

## 6. Going live

No code changes are needed.

- [ ] Every test in section 5 passes on a real Android phone
- [ ] Cashfree KYC and bank account approved. Sandbox access doesn't guarantee this
- [ ] UPI enabled in **Settings → Payment Methods**
- [ ] App or website approved in **Developers → Whitelisting**. The website needs contact, terms, and refund pages and prices in rupees
- [ ] Production keys generated, and set in your host's secret settings, not in a file
- [ ] `CASHFREE_ENV=PRODUCTION`, `APP_ENV=production`, `DEBUG=false`
- [ ] Webhook added again in the **Production** dashboard: `https://api.yourdomain.in/api/v1/payments/cashfree/webhook`
- [ ] Backend restarted, and the log says `Cashfree payments: PRODUCTION`
- [ ] Store build made with `EXPO_PUBLIC_API_URL` set to your live HTTPS address
- [ ] One small real order paid from a Play Store **internal testing** build, checked in the app, admin panel and dashboard, then refunded

Cashfree checks app integrity in production, so a sideloaded APK may be refused. Whitelisting may also ask for a Play Store link. Ask Cashfree support early how to whitelist an app that isn't public yet.

**Google Play:** the SDK adds the NFC permission to the app. Add Cashfree to your privacy policy and Data safety form: it receives the customer's phone number, an internal customer number and the amount.

**Rollback:** blank the first three `CASHFREE_` settings and restart. The app returns to direct UPI, if `MERCHANT_UPI_ID` is set.

## 7. Daily operation

- **Print only orders that show as Paid.** Never accept a screenshot.
- **Payment looks stuck:** open the order in the admin panel and press **Check with Cashfree**.
- **Red message on an order:** follow it. It usually means a refund is needed.
- **Refunds:** make them in the Cashfree dashboard. A full refund changes the order to Refunded automatically.
- **Cancelling a paid order doesn't refund it.** Do both.
- **"Payments are briefly unavailable":** check the backend log. It names the setting or the Cashfree error, never a key.
