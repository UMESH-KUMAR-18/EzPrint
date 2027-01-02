# EzPrint — On-Demand Document Printing & 24-Hour Doorstep Delivery

> **Technical Specification & Project Overview**  
> **Team:** EzPrint Founding Team | **Date:** December 2026

---

## Table of Contents

- [1. Executive Summary & Core Value Proposition](#1-executive-summary--core-value-proposition)
- [2. End-to-End Platform Workflow](#2-end-to-end-platform-workflow)
- [3. System Architecture & Technology Stack](#3-system-architecture--technology-stack)
  - [Architectural Data Flow](#architectural-data-flow)
- [4. Third-Party Services & Integrations](#4-third-party-services--integrations)
- [5. Portal Breakdown: Pages, Interfaces & Functionalities](#5-portal-breakdown-pages-interfaces--functionalities)
  - [5.1 Customer Mobile Application (User App)](#51-customer-mobile-application-user-app)
  - [5.2 Operations Admin Panel](#52-operations-admin-panel)
  - [5.3 Delivery Agent Interface](#53-delivery-agent-interface)
- [6. Infrastructure Cost & Investment Estimate](#6-infrastructure-cost--investment-estimate)
  - [Budget Summary](#budget-summary)

---

## 1. Executive Summary & Core Value Proposition

**EzPrint** is an on-demand document printing and doorstep delivery platform engineered around a strict **24-hour delivery Service Level Agreement (SLA)**. Customers upload PDF files from their mobile devices, customize print preferences, preview their documents, and pay via UPI to receive physical prints at their doorstep within 24 hours.

### Controlled Geographic Rollout (Pin-Code Gating)
To guarantee the 24-hour SLA during early-stage rollout without overextending logistics:
- EzPrint restricts service availability to **specific, approved geographic zones**.
- Administrators can **dynamically toggle active pin codes** directly in the database from the Operations Admin Panel.
- During checkout, the backend validates the customer's delivery address against the active pin-code list in PostgreSQL and **automatically blocks orders from unsupported areas**.

---

## 2. End-to-End Platform Workflow

The platform coordinates three distinct user roles—**Customer**, **Operations Admin / Print Partner**, and **Delivery Agent**—connected through a centralized FastAPI backend, PostgreSQL database, direct cloud object storage, and asynchronous Celery workers.

```mermaid
flowchart LR
    A["1. Customer Login (1-Tap Google OAuth or Email + OTP)"] --> B["2. Pin-Code Serviceability Check"]
    B --> C["3. PDF Upload via Pre-Signed URL & Preview"]
    C --> D["4. Print Customization & Dynamic Pricing"]
    D --> E["5. Address Pin-Code Validation & UPI Checkout"]
    E --> F["6. Order Recorded in PostgreSQL + Async Alerts"]
    F --> G["7. Admin Routes Job to Local Print Agent"]
    G --> H["8. Printed Order Assigned to Delivery Agent"]
    H --> I["9. Picked Up -> Google Maps Turn-by-Turn Navigation"]
    I --> J["10. Marked Delivered -> SLA Audit & Customer Arrival Alert"]
```

---

## 3. System Architecture & Technology Stack

EzPrint uses a **decoupled client-server architecture** designed for rapid mobile iteration, reliable asynchronous job processing, and low-overhead cloud hosting.

| Layer | Technology | Core Responsibility |
| :--- | :--- | :--- |
| **Mobile Frontend** | **React Native** | Cross-platform customer application for PDF upload, print customization, preview, and UPI checkout. |
| **Backend API** | **FastAPI** | High-performance Python REST API handling order lifecycle, pin-code validation, signed URL generation, and status endpoints. |
| **Primary Database** | **PostgreSQL** | Managed relational store for user profiles, order records, active pin codes, print partner assignments, and delivery timestamps. |
| **Task Queue & Broker** | **Celery + Redis** | Asynchronous background worker queue for dispatching notifications, processing order events, and offloading non-blocking tasks. |

### Architectural Data Flow

```mermaid
sequenceDiagram
    participant App as Customer App (React Native)
    participant API as Backend API (FastAPI)
    participant Storage as Cloud Object Storage
    participant DB as PostgreSQL
    participant Queue as Redis + Celery Workers
    participant Notify as FCM / Twilio

    App->>API: Request pre-signed upload URL
    API-->>App: Return time-limited signed URL
    App->>Storage: Direct PDF upload (bypasses FastAPI)
    App->>API: Submit order + delivery pin code + UPI payment intent
    API->>DB: Validate active pin code & record order
    API->>Queue: Enqueue notification & order event tasks
    Queue->>Notify: Dispatch push (FCM) / SMS (Twilio) alerts
```

1. **Direct-to-Cloud Upload:** Rather than routing large PDF files through the FastAPI server, the React Native app requests a pre-signed upload URL from FastAPI and uploads the PDF directly to cloud object storage.
2. **Synchronous Validation & Order Creation:** FastAPI validates the customer's pin code against PostgreSQL, confirms UPI payment status, and records the order.
3. **Asynchronous Event Dispatch:** Upon order creation or status changes (such as print dispatch or delivery completion), FastAPI enqueues background jobs in Redis for Celery workers to execute push and SMS notifications without delaying API responses.

---

## 4. Third-Party Services & Integrations

EzPrint relies on managed third-party services to minimize custom infrastructure while maintaining production-grade security, payments, and messaging.

| Service | Purpose | Integration Mechanism |
| :--- | :--- | :--- |
| **1-Tap Google Sign-In (OAuth)** | Passwordless user onboarding & login | Google OAuth (`expo-auth-session` on Expo Go / native One-Tap on builds) verified directly by FastAPI, issuing JWT access & refresh tokens stored in PostgreSQL (`₹0` forever). |
| **Resend (Email OTP)** | Email signup verification & password reset | Sends 6-digit OTP verification emails via Resend API during Email + Password registration (3,000 free emails/month). |
| **Cloud Object Storage** | Scalable PDF storage | Direct client uploads and secure print-agent downloads via time-limited signed URLs. |
| **UPI Payment Gateway** | Order checkout and payment | Native UPI payment intent flow with webhook/callback verification in FastAPI. |
| **Firebase Cloud Messaging (FCM)** | Real-time push notifications | Celery workers dispatch push alerts to customers and delivery agents on status updates (notifications only, not login auth). |
| **Twilio** | Transactional SMS alerts | Automated SMS fallback/confirmation for critical milestones such as order arrival. |
| **Google Maps** | Turn-by-turn delivery navigation | Native map intent launched from the Delivery Agent interface using destination coordinates. |

### Authentication setup

The root `.env` is read by FastAPI and `frontend/app.config.js`. Configure
`GOOGLE_WEB_CLIENT_ID`, `GOOGLE_ANDROID_CLIENT_ID` (for Android builds),
`GOOGLE_IOS_CLIENT_ID` (for iOS builds), `RESEND_API_KEY`, `EMAIL_FROM`, and a
strong random `JWT_SECRET_KEY`. OAuth client IDs are public identifiers; never
put an OAuth client secret, Resend key, or JWT secret in the app config or an
`EXPO_PUBLIC_` variable.

The backend creates the authentication tables on startup when PostgreSQL is
available. Email signup uses `POST /api/v1/auth/register` followed by
`POST /api/v1/auth/verify-email`; sign-in, Google sign-in, refresh, and logout
are available under `/api/v1/auth`. Signup codes expire after
`OTP_EXPIRE_MINUTES`, have a resend cooldown and hourly limit, and passwords are
stored as Argon2 hashes. Native Expo clients store JWTs in `expo-secure-store`.

### Mobile sign-in testing (Android)

Expo Go is not the right target for testing this app's native Google OAuth
configuration. Use an Expo development build instead:

1. In the same Google Cloud project, create a **Web application** OAuth client
   and an **Android** OAuth client. Configure the Android client with the app
   package `com.ezprint.app` and the SHA-1 signing certificate fingerprint for
   the build you will install (local debug builds and EAS builds may use
   different certificates).
2. Put the Web client ID in `GOOGLE_WEB_CLIENT_ID` and the Android client ID in
   `GOOGLE_ANDROID_CLIENT_ID` in the project-root `.env`. The backend validates
   token audiences against these IDs, and the Expo app reads them from app
   config. Restart the backend and Metro after changing them.
3. Start FastAPI from `backend`:

   ```powershell
   .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
   ```

4. Start an Android emulator or connect a USB-debugging-enabled Android phone.
   From `frontend`, set the API URL and build/install the development client:

   ```powershell
   $env:EXPO_PUBLIC_API_URL = "http://<computer-LAN-IP>:8000/api/v1"
   npx expo run:android
   ```

   For the Android emulator, use `http://10.0.2.2:8000/api/v1` instead. For a
   physical phone, use the computer's LAN IP, keep both devices on the same
   Wi-Fi, and allow ports 8000 and the Metro port through the computer firewall.
   For later JS-only sessions, start Metro with
   `npx expo start --dev-client --lan` and open the installed EzPrint
   development build, not Expo Go.

For iOS, also set an explicit `ios.bundleIdentifier` in `frontend/app.json`,
create a matching Google iOS OAuth client, and set `GOOGLE_IOS_CLIENT_ID`.

---

## 5. Portal Breakdown: Pages, Interfaces & Functionalities

The EzPrint ecosystem is divided into three specialized interfaces:
1. **Customer Mobile Application (User App)**
2. **Operations Admin Panel**
3. **Delivery Agent Interface**

---

### 5.1 Customer Mobile Application (User App)

Built in **React Native**, the customer app provides a streamlined workflow from document upload to doorstep tracking.

| Page / Screen | Key Interface Elements | Core Functionalities |
| :--- | :--- | :--- |
| **Authentication** | **1-Tap Google Sign-In** primary button; **Email + Password + Confirm Password + 6-digit Email OTP** secondary flow | Verifies Google ID tokens directly in FastAPI or sends 6-digit Email OTPs via Resend, links accounts by verified email in PostgreSQL, and issues 90-day JWT refresh tokens stored in `expo-secure-store`. |
| **Home & Serviceability** | Pin-code checker, upload call-to-action, active order cards | Checks whether the user's area is currently serviceable before or during order setup. |
| **PDF Upload & Preview** | File picker, upload progress bar, rendered document viewer | Uploads the PDF directly to cloud object storage via a signed URL and renders a visual preview. |
| **Print Customization** | Toggle controls for color/B&W, duplex, paper size, copies, binding | Calculates dynamic pricing based on page count and selected print specifications. |
| **Checkout & Payment** | Delivery address form, pin-code validation banner, UPI pay button | Validates the address pin code against active PostgreSQL zones, blocks unsupported areas, and processes UPI payment. |
| **Cart** | Any number of services (up to 10), one address, one bill | Prices every item on the server, charges delivery once, and places a single order with a single payment. |
| **Order Tracking** | Status timeline, 24-hour SLA indicator, support link | Displays real-time order states (`Placed`, `Printing`, `Out for Delivery`, `Delivered`) updated via backend events. |

---

### 5.2 Operations Admin Panel

The Admin Panel serves as the central control hub for order fulfillment, print partner coordination, and geographic rollout.

| Page / Section | Key Interface Elements | Core Functionalities |
| :--- | :--- | :--- |
| **Order Management** | Filterable order table, SLA countdown badges, order detail drawer | Tracks all incoming orders, payment confirmations, PDF download links, and real-time fulfillment statuses. |
| **Dynamic Pin-Code Control** | Searchable pin-code list, active/inactive toggle switches | Enables or disables specific pin codes directly in PostgreSQL to control app availability and protect the 24-hour SLA. |
| **Print Agent Dispatch** | Print job queue, local print partner selector, status assignment | Routes confirmed print jobs to local print agents with access to the customer's PDF and customization specs. |
| **Delivery Monitoring** | Agent assignment view, timestamp logs, completion audit | Assigns orders to delivery agents and reflects live completion timestamps once orders are marked delivered. |

---

### 5.3 Delivery Agent Interface

The Delivery Agent Interface is a lightweight mobile app or mobile web view connected directly to the FastAPI backend, designed for speed and simplicity on the road.

| Page / Screen | Key Interface Elements | Core Functionalities |
| :--- | :--- | :--- |
| **Agent Dashboard & Alerts** | Assigned order list, FCM push notification alerts | Notifies agents immediately when a new printed order is ready for pickup and delivery. |
| **Order Detail & Navigation** | Customer address card, contact info, **"Navigate"** button | Displays order details and passes destination coordinates directly to Google Maps via a map intent for one-tap turn-by-turn navigation. |
| **Status Update Controls** | **"Mark as Picked Up"** and **"Mark as Delivered"** action buttons | Calls the FastAPI status update endpoint, which logs the delivery timestamp in PostgreSQL, updates the Admin Panel, and triggers an automated arrival notification to the customer. |

---

## 6. Infrastructure Cost & Investment Estimate

EzPrint's architecture is optimized for **lean startup economics**, keeping fixed monthly infrastructure costs low while scaling variable costs with transaction volume.

| Cost Category | Service / Component | Pricing Model | Estimated Early-Stage Cost |
| :--- | :--- | :--- | :--- |
| **Compute & Queue** | Virtual Machine for FastAPI, Celery & Redis (e.g., DigitalOcean) | Fixed monthly | $15 – $25 / month |
| **Managed Database** | Managed PostgreSQL instance (e.g., DigitalOcean) | Fixed monthly | $15 – $25 / month |
| **Object Storage** | Cloud Object Storage (PDF files) | Free tier / usage-based | $0 / month (within free tier) |
| **Auth & Email OTP** | Direct FastAPI + PostgreSQL JWT (Google OAuth) & Resend Email OTP | Free forever (Google OAuth) + 3,000/mo free tier (Resend) | $0 / month (at launch) |
| **Push Notifications** | Firebase Cloud Messaging (FCM) | Free tier | $0 / month (within free tier) |
| **Payment Gateway** | UPI Payment Integration | Per-transaction percentage | ~1.5% – 2% per transaction (no fixed fee) |
| **SMS Messaging** | Twilio (optional SMS notifications) | Pay-as-you-go per SMS | Variable (scales with order volume) |

### Budget Summary
- **Total Fixed Monthly Baseline:** Budget **$30 – $50 per month** on DigitalOcean (or an equivalent cloud provider) to host the FastAPI backend, Celery/Redis workers, and managed PostgreSQL database.
- **Zero-Cost Launch Tiers:** Direct FastAPI + PostgreSQL JWT authentication with Google OAuth (`$0` at any scale), Resend Email OTP (3,000 emails/month free), cloud object storage, and Firebase Cloud Messaging (push notifications) operate at zero cost during launch and early growth.
- **Transaction-Linked Scaling:** Payment gateway charges apply only when revenue is collected, ensuring fixed burn remains minimal while validating product-market fit across active pin codes.
