# EzPrint: Go-Live Checklist

Everything to finish before real customers pay for orders. Work from top to bottom and change `[ ]` to `[x]` as you go.

- **[MUST]**: don't take real orders without it.
- **[LATER]**: can wait until after the Android launch.
- Detailed technical steps are in [PUBLISHING_CHECKLIST.md](PUBLISHING_CHECKLIST.md). This file links to them.
- `yourdomain.in` is a placeholder. Replace it once you have bought the domain.
- Legal, tax and store rules change. Confirm sections 1 and 4 with a CA or lawyer.

---

## 1. Name and business

- [ ] **[MUST]** Final name chosen. Another "EzPrint" printing service already appears online in India, so search the [IP India](https://ipindia.gov.in) trademark records, the Play Store and the App Store.
- [ ] **[MUST]** Android ID confirmed (`com.ezprint.app` today). It can never change after publishing.
- [ ] **[MUST]** Business type decided: sole proprietorship if alone, LLP or Private Limited if there is a partner.
- [ ] **[MUST]** CA consulted on GST: whether you must register, the correct printing rate, and what your bills must show.
- [ ] **[MUST]** Business bank account and business UPI ID opened.
- [ ] Udyam (MSME) registration done (free).
- [ ] Punjab Shops Act intimation filed (within 6 months of starting, for under 20 workers).
- [ ] **[LATER]** Trademark application filed.

## 2. Domain

- [ ] **[MUST]** Domain bought, renewal price checked, auto-renew on, registrar account protected with 2-step login.
- [ ] **[MUST]** DNS managed in one place (e.g. Cloudflare, free).

| Address | Used for | Done |
| :--- | :--- | :---: |
| `yourdomain.in` | Website and policy pages | [ ] |
| `api.yourdomain.in` | Backend. The admin panel is at `/admin/` | [ ] |
| `no-reply@yourdomain.in` | Sends signup and password codes through Resend | [ ] |
| `support@yourdomain.in` | Inbox you read every day. Must be able to **receive** mail | [ ] |
| `files.yourdomain.in` | Optional: public **banner** images only, never customer files | [ ] |

- [ ] **[MUST]** Resend's DNS records added and the domain shows as verified.
- [ ] **[MUST]** Website and `api.` both open with `https://`.

## 3. Website pages

Each page must be public (no login) and work on a phone.

- [ ] **[MUST]** `/`: what you print, areas served, prices, how to order
- [ ] **[MUST]** `/privacy`: privacy policy
- [ ] **[MUST]** `/terms`: terms of service
- [ ] **[MUST]** `/refunds`: cancellation and refund policy
- [ ] **[MUST]** `/delivery`: delivery policy
- [ ] **[MUST]** `/contact`: legal business name, address, phone, email, support hours, grievance officer
- [ ] **[MUST]** `/delete-account`: how to request account deletion without opening the app
- [ ] **[MUST]** Privacy, Terms and Refunds linked inside the app (Profile and checkout). Today the app only has a short privacy summary.

## 4. What each policy must say

The policies must match what the app really does.

### Privacy policy
- [ ] What you collect: name, email, phone, address, map location, uploaded files, order and payment reference
- [ ] Why you collect it: login, printing, delivery, support
- [ ] Who processes it: hosting, database, file storage, Resend, Google, and any payment gateway or delivery partner
- [ ] How long you keep files, including **cancelled and unpaid orders**. The app deletes files automatically only when an order is marked **delivered**
- [ ] How long you keep order and billing records
- [ ] How to see, correct or delete personal data, and how to complain
- [ ] Extra care for ID cards, certificates and photos, and your rule for users under 18
- [ ] Reviewed against India's data protection law (DPDP Act)

### Terms of service
- [ ] Customers must have the right to print what they upload
- [ ] What you refuse to print: fake IDs or certificates, currency, illegal content, pirated books
- [ ] Customer is responsible for mistakes in the file; you are responsible for print faults
- [ ] Prices, taxes, delivery areas, and your right to refuse or pause orders

### Cancellation and refunds
- [ ] Unpaid order: customer can cancel in the app (works today)
- [ ] Paid, not printed: decide the rule. Customers must contact you today, as the app has no button for this
- [ ] Already printed: decide the rule
- [ ] Bad print, wrong pages, damage or missing items: free reprint or refund, and the time limit to report it
- [ ] How many days a refund takes

### Delivery
- [ ] Areas, working days, order cut-off time and delivery fee
- [ ] What "24-hour delivery" means: when the clock starts, holidays, and what the customer gets if you are late
- [ ] What happens if the customer isn't available

## 5. App work still to build

- [ ] **[MUST]** Account deletion inside the app (none exists today)
- [ ] **[MUST]** Policy links inside the app
- [ ] **[MUST]** Automatic deletion of files from cancelled orders and abandoned uploads
- [ ] **[MUST]** Google Maps key added to the Android build ([steps](PUBLISHING_CHECKLIST.md#1-google-maps-key-android--protect-your-bill))
- [ ] **[MUST]** Google sign-in tested on the real store build, not only Expo Go
- [ ] **[MUST]** First EAS Android build made and tested (`eas.json` is ready)
- [ ] Alert to you when a new order or payment arrives. Until then, keep the admin panel open during working hours
- [ ] **[MUST]** Cashfree tested in Sandbox, then switched to Production ([steps](PAYMENT_INTEGRATION.md))
- [ ] **[LATER]** iPhone: app ID, Sign in with Apple or a similar private login, Apple Developer account

## 6. Server and accounts

- [ ] **[MUST]** Always-on backend hosting
- [ ] **[MUST]** Live PostgreSQL database with daily backups, and one restore tested
- [ ] **[MUST]** Private storage bucket for customer files, separate public bucket for banners ([steps](PUBLISHING_CHECKLIST.md#4-file-storage-customer-pdfs-and-photos))
- [ ] **[MUST]** `APP_ENV=production` and `DEBUG=false`. In development mode, customers can mark their own orders as paid
- [ ] **[MUST]** New long `JWT_SECRET_KEY`, and `CORS_ORIGINS` limited to your domains ([security steps](PUBLISHING_CHECKLIST.md#7-server-security))
- [ ] **[MUST]** `EXPO_PUBLIC_API_URL` points to `https://api.yourdomain.in`
- [ ] **[MUST]** `MERCHANT_UPI_ID`, `MERCHANT_NAME`, `SUPPORT_EMAIL`, `SUPPORT_PHONE` and `SUPPORT_HOURS` filled in
- [ ] **[MUST]** Strong admin password, and only trusted people are admins
- [ ] Uptime alert and spending alerts switched on

## 7. Shop and selling

- [ ] **[MUST]** Cost per page worked out: paper, toner, wastage, packing, rider
- [ ] **[MUST]** Prices, delivery fee and free-delivery limit set so a **small order still makes money**
- [ ] **[MUST]** Shop location and one live delivery area set in the admin panel
- [ ] **[MUST]** Only services you can really produce are switched on
- [ ] **[MUST]** Printer, paper, toner, binding and lamination stock ready, with a backup printer or nearby shop
- [ ] **[MUST]** Delivery person arranged, with a backup
- [ ] **[MUST]** Daily routine agreed: match the UPI payment **in your bank or UPI app**, confirm, print, check pages, pack, deliver, mark delivered
- [ ] Never confirm a payment from a customer's screenshot alone
- [ ] Bill format ready, as advised by the CA

## 8. Play Store

- [ ] **[MUST]** Developer account opened ($25 once) and identity verified
- [ ] **[MUST]** Icon, feature graphic, screenshots, short and full description
- [ ] **[MUST]** Privacy policy link and account deletion link added
- [ ] **[MUST]** Data safety form, content rating and target age completed, matching the privacy policy
- [ ] **[MUST]** Test login given to Google's reviewers, with an address inside your delivery area
- [ ] **[MUST]** New personal account: closed test with **12 testers for 14 days in a row**, then apply for production ([Google's rule](https://support.google.com/googleplay/android-developer/answer/14151465))

## 9. Final test on a real Android phone

Use the store build and the live server.

- [ ] Sign up by email (code arrives) and with Google
- [ ] Reset a password
- [ ] Add an address on the map; an address outside the area shows a friendly message
- [ ] Upload a small PDF, a large PDF and a photo
- [ ] Price in the app matches the bill
- [ ] Pay a real order by UPI, confirm it, print it and deliver it
- [ ] Files are gone after the order is marked delivered
- [ ] Cancel an unpaid order, and refund a paid one
- [ ] Pause and resume orders from the admin panel
- [ ] Delete an account
- [ ] WhatsApp and email support open correctly from the Help screen

---

## Ready to sell?

Go live only when all five are true:

- [ ] Every **[MUST]** above is done
- [ ] At least 10 real test orders were delivered on time
- [ ] An average order makes a profit after all costs
- [ ] Someone answers support during the published hours
- [ ] You can pause orders quickly if something breaks

**Launch small:** one area or college first. Expand after two weeks of on-time deliveries.
