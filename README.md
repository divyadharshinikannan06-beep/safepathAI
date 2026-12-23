# SafePath AI — Personal Travel Awareness & Route Readiness Platform

SafePath AI is a responsive MERN-stack personal navigation and travel-awareness web application (React + Vite frontend, Node.js + Express.js backend, MongoDB Atlas + Mongoose). It integrates OpenStreetMap routing and point-of-interest data with time-aware explainable route comparison (**TAMORSI v1**), generalized community hazard advisories, a grounded conversational travel companion, explicit user-confirmed SOS tools, foreground Journey Guardian check-ins, and privacy-preserving user preferences.

> **Important Scope & Safety Notice:** SafePath AI is an informational travel-planning and preparedness tool. It is **not** a crime-prediction system, guaranteed personal-safety oracle, autonomous emergency alarm, or emergency dispatch service. When in immediate danger in India, dial **112** directly.

---

## System Architecture

```text
+-----------------------------------------------------------------------+
| Frontend SPA (React 19, Vite 8, Tailwind CSS 4, MapLibre GL JS)       |
| - Protected Routes, Auth/Preferences/Travel React Contexts            |
| - Foreground Web Geolocation API & Web Speech API (opt-in only)       |
| - Vite `/api` proxy (dev) -> Express Backend (`http://localhost:4000`) |
+-----------------------------------+-----------------------------------+
                                    | HTTPS / Same-Site Cookies + X-CSRF-Token
                                    v
+-----------------------------------------------------------------------+
| Express.js API Server (`backend/src/app.js`)                          |
| - Security: Helmet, Restricted CORS, Double-Submit Signed CSRF,       |
|   Per-Domain Rate Limiters, HttpOnly Session Validation               |
| - Modules: Auth/OTP, Maps & TAMORSI v1, Safety Reports, Companion,    |
|   SOS, Journey Guardian, Profile & User Preferences                   |
+----------+------------------------+-----------------------+-----------+
           |                        |                       |
           v                        v                       v
+--------------------+  +------------------------+  +-------------------+
| MongoDB Atlas      |  | OpenStreetMap Stack    |  | External Services |
| (Mongoose ODM)     |  | - Nominatim Search     |  | - Resend API      |
| 10 Collections w/  |  | - OSRM (Drive/Walk/    |  |   (OTP & user-    |
| TTL & 2dsphere     |  |   Bicycle)             |  |   confirmed SOS)  |
| Geospatial Indexes |  | - Overpass + Mirrors   |  | - Optional Local  |
|                    |  |   + opening_hours.js   |  |   Ollama Runtime  |
+--------------------+  +------------------------+  +-------------------+
```

---

## Technology Stack

- **Frontend:** React (`^19.3.1`), React Router DOM (`^7.18.7`), Vite (`^8.4.3`), Tailwind CSS (`^4.3.5`), MapLibre GL JS (`^6.23.1`), Lucide React icons, `@fontsource/manrope`, `@capacitor/core` (web runtime capability detection; native Android APK packaging deferred).
- **Backend:** Node.js (`v24+` / `>= 20.19.0`), Express.js (`^4.21.2`), Mongoose (`^9.13.6` with `mongodb@7.9.1` & `bson@7.4.0`), `bcryptjs`, Node `crypto` (HMAC OTP hashing, timing-safe comparison, signed CSRF/reset tokens), `helmet`, `cors`, `cookie-parser`, `express-rate-limit`.
- **Geospatial & OpenStreetMap Ecosystem:** MapLibre GL JS + OpenFreeMap Positron style tiles, Nominatim geocoding (explicit submitted queries), OSRM routing (`car`, `foot`, `bike`), Overpass API + controlled mirror fallback, `opening_hours` (`^3.16.0`), `@photostructure/tz-lookup` (`^11.8.0`).
- **Messaging & Notifications:** Resend API (`^4.1.2`) for verification OTPs, password reset OTPs, and user-confirmed SOS / check-in emails.

---

## Core Modules

1. **Onboarding, Authentication & Account Security:**
   - First-launch onboarding slides, email/password registration, 6-digit single-use email OTP verification (`5 min` expiry, `60s` resend cooldown, max `5` attempts, keyed HMAC hashing), login, forgot password -> separated reset OTP -> password reset confirmation, and `HttpOnly` cookie sessions with `sessionVersion` invalidation across all devices after password reset or password change.
2. **Home Dashboard & Application Navigation (`/home`):**
   - Dynamic user greeting/initials from authenticated session, opt-in browser location request control, destination quick launch to Explore, four feature cards, standby emergency readiness cards, responsive desktop sidebar + mobile bottom bar (`AppLayout`).
3. **Interactive Explore & Map Interface (`/explore`):**
   - OpenStreetMap vector map rendering (`MapLibre GL JS`), explicit Nominatim location search, OSRM alternative route polylines (`DRIVE`, `WALK`, `BICYCLE`), departure time picker (`Leave now` vs scheduled date/time), and filterable nearby essential services (`hospital`, `pharmacy`, `police`, `petrol_station`, `shop`).
4. **TAMORSI v1 Route Recommendation (`/api/maps/routes/analyze`):**
   - Time-aware segmentation, arrival-time estimation per segment, deduplicated corridor POI matching, timezone-aware `opening_hours` classification (`OPEN`, `CLOSED`, `UNKNOWN`), separate suitability vs data-confidence scoring, and deterministic reason/limitation explanations.
5. **Danger Zones & Community Reporting (`/danger-zones`):**
   - Interactive generalized hazard map (`~350 m` grid buckets), category filters (`broken_streetlight`, `damaged_road`, `road_obstruction`, `flooding`, `public_infrastructure`, `general_travel_concern`), duplicate detection/corroboration without auto-truth assignment, PII/private-detail blocking, municipal streetlight complaint tracking workflow, and moderator-only RBAC verification (`MODERATOR_EMAILS`).
6. **AI Travel Companion (`/companion`):**
   - Session-only conversational assistant grounded in sanitized Explore routes, Journey status, and active advisories. Runs deterministically when cloud Gemini keys and local Ollama runtimes are unavailable, rejects prompt-injection attempts, strips accidental PII before any AI call, supports opt-in single-utterance Web Speech input/synthesis, and surfaces explicit emergency actions requiring manual confirmation.
7. **SOS & Emergency Assistance (`/sos`):**
   - Direct India helpline quick calling (**112**, **100**, **108**, **1091**) with explicit dial confirmation, trusted emergency contact CRUD (up to 5 contacts per user), idempotent SOS prepare/confirm workflow, recipient delivery state tracking (`QUEUED`, `SENT`, `FAILED`, `ACKNOWLEDGED`, `CANCELLED`), manual device SMS link drafts, and 72-hour retention TTL.
8. **Journey Guardian & Safety Check-Ins (`/journey`):**
   - Lifecycle state machine (`NOT_STARTED`, `ACTIVE`, `CHECK_IN_DUE`, `CHECK_IN_MISSED`, `COMPLETED`, `CANCELLED`), single active journey guard, foreground-only GPS progress & deviation/delay heuristics (suppressed when GPS accuracy > 150 m), configurable `5 / 10 / 15 min` timers, **I'm Safe** & snooze actions, and optional trusted contact check-in previews. Missed check-ins never automatically contact police or dispatch SOS.
9. **Activity & Notifications (`/notifications`):**
   - Real-time activity summary backed by live Journey Guardian, SOS event, and Profile preference records without fabricated alert histories.
10. **Profile, Settings & User Preferences (`/profile`):**
    - Display name updates (registered email locked), verified password rotation, persistent safety/companion/notification defaults integrated across Explore, Journey, Companion, and SOS, passive permission status checks, 72h retention summary, confirmed Account Data Deletion Request/Cancel flags, and full methodology & attribution guide.

---

## TAMORSI v1 Route Recommendation Algorithm

Full Name: **SafePath Time-Aware Multi-Objective Route Suitability Index (TAMORSI v1)** (`backend/src/services/routeAnalysis/routeRanker.js`).

### Scoring & Weight Formula

Given candidate routes returned by OSRM (`d` = route duration in seconds, `L` = route distance in meters, `km = max(0.5, L / 1000)`):

1. **Travel Efficiency Scores** (`clamp01` bounds to `[0, 1]`):
   - $\text{durationScore} = \frac{\min(d_{\text{candidates}})}{d}$
   - $\text{distanceScore} = \frac{\min(L_{\text{candidates}})}{L}$
2. **Service Density Score**:
   - $\text{recordedPerKm} = \frac{\text{recordedAmenities}}{km}$, normalized against $\max(4,\; \max(\text{recordedPerKm}))$
3. **Time-Aware Open Amenity Score**:
   - At the estimated segment pass-through timestamp in local timezone (`Asia/Kolkata` via `tz-lookup`), each corridor amenity's OpenStreetMap `opening_hours` tag is evaluated into `OPEN`, `CLOSED`, or `UNKNOWN`.
   - $\text{openPerKm} = \frac{\text{openAmenities}}{km}$, normalized against $\max(2,\; \max(\text{openPerKm}))$
   - $\text{openShareAmongKnown} = \frac{\text{openCount}}{\text{knownHoursCount}}$ when $\text{knownHoursCount} > 0$, or neutral **`0.5`** when `knownHoursCount == 0` (**missing tags are never treated as closed**).
   - $\text{openAmenityScore} = 0.6 \times \text{normalizedOpenPerKm} + 0.4 \times \text{openShareAmongKnown}$
4. **Data Completeness Score**:
   - $\text{completenessScore} = 0.5 \times \text{hoursCoverageRatio} + 0.5 \times \text{segmentCoverageRatio}$
5. **Suitability Score** (`0–100`, computed only when Overpass amenity retrieval succeeds):
   $$\text{suitabilityScore} = \text{round}\big(100 \times (w_1 \cdot \text{durationScore} + w_2 \cdot \text{distanceScore} + w_3 \cdot \text{serviceDensityScore} + w_4 \cdot \text{openAmenityScore} + w_5 \cdot \text{completenessScore})\big)$$
   Default configurable weights (`DEFAULT_RANKING_WEIGHTS`, normalized to sum to `1.0`):
   - `duration`: `0.30`
   - `distance`: `0.15`
   - `serviceDensity`: `0.20`
   - `openAmenities`: `0.25`
   - `dataCompleteness`: `0.10`
6. **Separate Data Confidence Score** (`0–100`):
   $$\text{confidenceScore} = \text{round}\big(100 \times (0.45 \cdot \text{hoursCoverageRatio} + 0.35 \cdot \text{segmentCoverageRatio} + 0.20 \cdot \text{durationFidelity})\big)$$
   (`durationFidelity = 1.0` for `OSRM_STEPS`, `0.7` for linear speed approximation). Confidence tiers: `HIGH` ($\ge 70$), `MODERATE` ($\ge 45$), `LOW` ($\ge 25$), `INSUFFICIENT` ($< 25$).

### Insufficient Data Guardrail & Limitations
- If `amenityDataStatus !== 'OK'`, total recorded amenities $= 0$, fewer than 2 recorded amenities with 0 known hours, or `maxConfidenceAllRoutes < 25`, TAMORSI returns **`INSUFFICIENT_DATA`** with `recommendedRouteId: null` rather than inventing a "safer" recommendation.
- TAMORSI **never** models crime incidence, street lighting, traffic congestion, or pedestrian crowd density, and its score must **not** be interpreted as a probability of personal safety.

---

## MongoDB Collections

| Collection | Model | Purpose & Retention / Indexes |
| :--- | :--- | :--- |
| `users` | `User` | Authenticated user profiles, `bcrypt` password hash, `isEmailVerified`, `sessionVersion`, timestamps |
| `sessions` | `Session` | Server-side session identifiers & TTL index for session invalidation |
| `otpchallenges` | `OtpChallenge` | Keyed HMAC-hashed 6-digit registration/reset OTPs (`otpHash`), attempt counter, TTL expiry |
| `passwordresetauths` | `PasswordResetAuth` | Single-use authorization tokens issued after verified reset OTP |
| `userpreferences` | `UserPreferences` | Unique `userId` settings (interval, mode, companion voice, notifications, deletion request state) |
| `safetyreports` | `SafetyReport` | Generalized community reports (~350 m buckets), `2dsphere` geospatial index, complaint workflow & expiry |
| `reportmoderationlogs` | `ReportModerationLog` | Immutable audit log of report creation, corroboration, moderator verification & resolution |
| `trustedcontacts` | `TrustedContact` | Owner-isolated emergency contacts (`max 5` per user) |
| `sosevents` | `SosEvent` | Confirmed SOS records, optional snapshot coordinates, recipient notification status, 72h TTL |
| `journeysessions` | `JourneySession` | Active/historical journey state machine, check-in logs, progress snapshot, 72h TTL |

---

## API Endpoints Overview

All mutating endpoints (`POST`, `PUT`, `DELETE`) enforce Origin/Referer verification and signed `X-CSRF-Token` double-submit validation (`/api/auth/csrf`).

- **Health:** `GET /api/health`
- **Authentication (`/api/auth`):**
  - `GET /csrf`, `GET /me`, `GET /password-reset/status`
  - `POST /register`, `POST /register/verify-otp`, `POST /register/resend-otp`
  - `POST /login`, `POST /logout`
  - `POST /forgot-password`, `POST /password-reset/resend-otp`, `POST /password-reset/verify-otp`, `POST /password-reset/confirm`
- **Maps & TAMORSI v1 (`/api/maps`, auth + CSRF + maps limiter):**
  - `GET /capabilities`
  - `POST /search`, `POST /reverse`, `POST /routes`, `POST /routes/analyze`, `POST /places/nearby`
- **Community Safety Reports (`/api/safety-reports`, auth + CSRF):**
  - `GET /categories`, `GET /advisories`, `GET /`, `GET /:reportId/history`
  - `POST /` (submit report), `POST /:reportId/moderate` (moderator RBAC only)
- **AI Companion (`/api/companion`, auth + CSRF):**
  - `GET /status`, `POST /chat`
- **SOS & Trusted Contacts (`/api/sos`, auth + CSRF):**
  - `GET /state`
  - `POST /contacts`, `PUT /contacts/:contactId`, `DELETE /contacts/:contactId`
  - `POST /events`, `POST /events/:eventId/confirm`, `POST /events/:eventId/cancel`, `POST /events/:eventId/acknowledge`
- **Journey Guardian (`/api/journey`, auth + CSRF):**
  - `GET /current`
  - `POST /`, `POST /:journeyId/progress`, `POST /:journeyId/checkin`, `POST /:journeyId/check-in-contact`, `POST /:journeyId/complete`, `POST /:journeyId/cancel`
- **Profile & Preferences (`/api/profile`, auth + CSRF):**
  - `GET /`, `PUT /`, `PUT /preferences`, `POST /change-password`, `POST /deletion-request`

---

## Environment Variables (No Secrets Included)

### Frontend (`/.env` from `/.env.example`)
- `VITE_API_BASE_URL` — Leave empty in Vite dev to use the `/api` proxy (`http://localhost:4000`), or set the deployed backend origin.
- `VITE_MAP_STYLE_URL` — MapLibre style JSON URL (defaults to `https://tiles.openfreemap.org/styles/positron`).

### Backend (`/backend/.env` from `/backend/.env.example`)
- `NODE_ENV`, `PORT`, `TRUST_PROXY`, `CORS_ORIGINS`
- `MONGODB_URI` — MongoDB Atlas connection string (`mongodb+srv://...`)
- `RESEND_API_KEY`, `RESEND_FROM_EMAIL` — Resend API key and verified sender (`onboarding@resend.dev` for Resend owner-only sandbox tests, or verified domain for external delivery)
- `SESSION_SECRET`, `OTP_HMAC_SECRET`, `CSRF_SECRET`, `RESET_TOKEN_SECRET` — Four distinct `>= 32`-character cryptographic secrets
- `COOKIE_SECURE`, `COOKIE_SAME_SITE`
- `BCRYPT_SALT_ROUNDS`, `SESSION_TTL_DAYS`, `OTP_EXPIRY_MINUTES`, `OTP_RESEND_COOLDOWN_SECONDS`, `OTP_MAX_ATTEMPTS`, `RESET_AUTH_EXPIRY_MINUTES`
- `OSM_USER_AGENT`, `OSM_CONTACT_EMAIL`, `GEOCODING_PROVIDERS`, `GEOAPIFY_API_KEY`, `LOCATIONIQ_API_KEY`, `PHOTON_BASE_URL`, `NOMINATIM_BASE_URL`, `OSRM_DRIVE_BASE_URL`, `OSRM_WALK_BASE_URL`, `OSRM_BICYCLE_BASE_URL`, `OVERPASS_API_URL`, `OVERPASS_FALLBACK_URLS`, `MAPS_REQUEST_TIMEOUT_MS`
- `MODERATOR_EMAILS` — Comma-separated emails granted moderation rights on `/api/safety-reports/:reportId/moderate`
- `AI_PROVIDER_MODE` (`auto` | `deterministic` | `ollama`), `OLLAMA_BASE_URL`, `OLLAMA_MODEL`, `AI_PROBE_TIMEOUT_MS`, `AI_REQUEST_TIMEOUT_MS`, `GEMINI_API_KEY` *(optional future provider, currently disabled)*
- `SOS_RETENTION_HOURS`, `SOS_DUPLICATE_WINDOW_SECONDS`, `JOURNEY_CHECKIN_GRACE_SECONDS`

---

## Installation & Running Locally

1. **Install dependencies:**
   ```powershell
   npm install
   npm --prefix backend install
   ```
2. **Configure environments (no secrets committed):**
   - Copy `.env.example` -> `.env` (optional for default Vite dev proxy).
   - Copy `backend/.env.example` -> `backend/.env` and populate `MONGODB_URI`, 4 distinct secrets (`SESSION_SECRET`, `OTP_HMAC_SECRET`, `CSRF_SECRET`, `RESET_TOKEN_SECRET`), `RESEND_API_KEY`, and `RESEND_FROM_EMAIL`.
   - **MongoDB Atlas Network & Connection Timeouts:** Add your current public IPv4 address to **MongoDB Atlas → Network Access → IP Access List** (avoid weakening production clusters to open public allowlists) and ensure outbound TCP port `27017` is reachable. `backend/src/config/db.js` configures `serverSelectionTimeoutMS: 20000`, `connectTimeoutMS: 15000`, and `socketTimeoutMS: 30000` so transient single-shard TLS latency spikes do not prematurely trigger `ReplicaSetNoPrimary`.
   - **Resend Verified Sender Domain Requirements:** Using `RESEND_FROM_EMAIL=SafePath AI <onboarding@resend.dev>` only works in Resend sandbox mode for your own Resend owner email. To send registration OTPs, password reset emails, or SOS alerts to third-party recipients/trusted contacts:
     1. Register and verify a domain you control in **Resend Dashboard → Domains → Add Domain**.
     2. Publish Resend's generated **DKIM (`TXT`)**, **SPF (`TXT`)**, and return-path **MX** records with your DNS provider (plus optional `_dmarc` `TXT`).
     3. Wait for domain status `Verified` in Resend, then update `RESEND_FROM_EMAIL` to an address on that verified domain (e.g., `SafePath AI <no-reply@yourdomain.com>`).
     4. Keep `RESEND_API_KEY` scoped as sending-only in production.
3. **Start backend & frontend (two terminals):**
   ```powershell
   npm --prefix backend run dev
   npm run dev
   ```
4. Open `http://localhost:5173`.

---

# SafePath AI — Cloud Deployment Preparation & Guide

## Recommended Hosting Architecture

| Component | Recommended Provider | Verified Pricing & Eligibility Notes |
| :--- | :--- | :--- |
| **React + Vite SPA** | **Vercel (Hobby)** or **Netlify (Free)** | **Vercel Hobby:** \$0/mo (**strictly non-commercial/personal use**; Pro is \$20/mo per seat), 100 GB bandwidth & 1M requests/mo.<br>**Netlify Free:** \$0/mo, **300 shared monthly credits** (bandwidth `20 credits/GB` ≈ 15 GB max if 0 deploys, production deploy `15 credits`, pauses site at limit; Personal is \$9/mo). |
| **Express.js API** | **Render (Web Service)** | **Free Tier:** \$0/mo, 750 instance hrs/mo, 512 MB RAM, 5 GB bandwidth/mo, **sleeps after 15 min inactivity (30–60s cold start)**, ephemeral disk.<br>**Starter Tier (\$7/mo):** Always-on, no cold-start sleep, custom scale. |
| **Database** | **MongoDB Atlas (M0)** | Reuse existing `safepath_ai` cluster (preservation of collections/indexes). Requires allowlisting hosted backend outbound IPs in Atlas Network Access. |
| **Email Delivery** | **Resend** | **Free Tier:** \$0/mo, **100 emails/day** (`3,000/month`), up to 3 custom domains. Sandbox `onboarding@resend.dev` restricts delivery to Resend owner email only. |

**Why Same-Origin Proxying is Recommended (`vercel.json` / `netlify.toml`):**
Proxying `https://<your-frontend>/api/*` through Vercel/Netlify to Render keeps `HttpOnly` auth cookies (`safepath_sid`, CSRF cookie) **same-site** (`COOKIE_SAME_SITE=lax`, `COOKIE_SECURE=true`), preventing Safari ITP and mobile browser third-party cookie blocking.

---

## Step-by-Step Cloud Deployment Instructions

### Step 1: Deploy Backend on Render (`render.yaml`)
1. Connect this repository in **Render → New → Blueprint** (or Web Service using `rootDir: backend`).
2. Render picks up [`render.yaml`](file:///c:/Users/Divya/OneDrive/Desktop/safe/render.yaml):
   - Build command: `npm install` (with `backend/package.json` `engines.node >= 20.19.0`)
   - Start command: `npm start`
   - Health check path: `/api/health`
3. Configure required secret environment variables in Render (`sync: false` entries) and note the assigned `https://<your-backend>.onrender.com` URL.
4. Add Render's static outbound IP addresses (or restricted NAT/VPC egress ranges on paid plans; free Render uses shared dynamic egress pools, see Remaining Blockers below) to **MongoDB Atlas → Network Access**.

### Step 2: Deploy Frontend on Vercel or Netlify
- **Option A — Vercel ([`vercel.json`](file:///c:/Users/Divya/OneDrive/Desktop/safe/vercel.json)):**
  1. Connect repo root in **Vercel → Add New Project** (Framework: Vite, Build: `npm run build`, Output: `dist`).
  2. For same-origin `/api` proxying, insert `{ "source": "/api/:path*", "destination": "https://<your-backend>.onrender.com/api/:path*" }` as the first entry in `vercel.json` `"rewrites"` (keeping `"source": "/((?!api/).*)"` second for SPA refresh safety) and keep `VITE_API_BASE_URL` empty.
  3. Set backend `CORS_ORIGINS=https://<your-vercel-app>.vercel.app`, `TRUST_PROXY=2` (Vercel proxy -> Render proxy), `COOKIE_SAME_SITE=lax`, `COOKIE_SECURE=true`.
- **Option B — Netlify ([`netlify.toml`](file:///c:/Users/Divya/OneDrive/Desktop/safe/netlify.toml)):**
  1. Deploy repo root using `netlify.toml`.
  2. Uncomment the `/api/*` redirect rule in `netlify.toml` with your Render backend URL and keep `VITE_API_BASE_URL` empty.
- *(Direct Cross-Origin Alternative without Proxy)*: Leave proxy rewrites off, set frontend `VITE_API_BASE_URL=https://<your-backend>.onrender.com`, and set backend `COOKIE_SAME_SITE=none`, `COOKIE_SECURE=true`, `TRUST_PROXY=1`. Note Safari/iOS WebViews may block third-party `SameSite=None` cookies compared to the same-origin proxy setup.

---

## Environment Variable Checklist (No Secrets)

### Frontend (`/.env.example`)
- `VITE_API_BASE_URL`: Leave blank when using Vite proxy (`dev`) or Vercel/Netlify `/api/*` rewrites (`prod`); set full `https://...` backend URL only for direct cross-origin mode or APK builds.
- `VITE_MAP_STYLE_URL`: Permitted MapLibre style URL (default `https://tiles.openfreemap.org/styles/positron`).

### Backend (`/backend/.env.example`)
- `NODE_ENV=production`, `PORT` *(injected automatically by Render)*
- `TRUST_PROXY`: `1` (Render direct) or `2` (Vercel/Netlify proxy -> Render) — never raw permissive boolean `true` in production (`env.js` normalizes `'true'` safely to `1`).
- `MONGODB_URI`: Existing MongoDB Atlas connection string (`mongodb+srv://...`).
- `CORS_ORIGINS`: Exact comma-separated frontend origins without trailing slashes (e.g. `https://safepath.vercel.app`).
- `SESSION_SECRET`, `OTP_HMAC_SECRET`, `CSRF_SECRET`, `RESET_TOKEN_SECRET`: Four distinct `>= 32`-byte random secrets.
- `COOKIE_SECURE=true`, `COOKIE_SAME_SITE=lax` *(with `/api/*` proxy)* or `none` *(direct cross-site HTTPS)*.
- `RESEND_API_KEY` *(sending-only scoped key)*, `RESEND_FROM_EMAIL` *(verified domain sender required for external users/contacts)*.
- `OSM_USER_AGENT`, `OSM_CONTACT_EMAIL`, `NOMINATIM_BASE_URL`, `OSRM_DRIVE_BASE_URL`, `OSRM_WALK_BASE_URL`, `OSRM_BICYCLE_BASE_URL`, `OVERPASS_API_URL`, `MAPS_REQUEST_TIMEOUT_MS`.
- `AI_PROVIDER_MODE=deterministic` *(recommended on cloud containers lacking Ollama)*, `MODERATOR_EMAILS`, `SOS_RETENTION_HOURS`, `SOS_DUPLICATE_WINDOW_SECONDS`, `JOURNEY_CHECKIN_GRACE_SECONDS`.

---

## Rollback Instructions

1. **Frontend (Vercel / Netlify):** Use the hosting dashboard **Deployments → Instant Rollback** to revert to the previous static bundle without database changes.
2. **Backend (Render):** Select **Events / Deploys → Rollback** to redeploy the previous verified commit. Because Mongoose schemas remain additive and backward-compatible, **do not run destructive database drops or resets during rollback**.
3. **Codebase Recovery:** Pre-upgrade Mongoose v8 source and lockfiles remain preserved in the non-secret verification backup directory if manual restoration is ever needed.

---

## Android APK Preparation Review (No APK Packaged Yet)

Reviewed existing web modules against upcoming Capacitor Android packaging (`@capacitor/core` wrapper already present in [`src/services/platform.js`](file:///c:/Users/Divya/OneDrive/Desktop/safe/src/services/platform.js)):
- **GPS (`ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION`):** Foreground `getCurrentPosition` (`useGeolocation.js`) and `watchPosition` (`useJourneyLocationWatcher.js`) clean up watchers on journey stop/unmount. No background tracking exists; Android manifest permissions and OS background-service disclaimers will be required only if explicit background mode is added later.
- **Microphone & Speech (`RECORD_AUDIO`):** Voice dictation in `useVoiceAssistant.js` relies on `SpeechRecognition` / `webkitSpeechRecognition` and `speechSynthesis`. Android System WebView support varies across devices and Google speech services; existing text chat remains automatic fallback.
- **Hosted Auth in APK WebView:** Native APK assets load from `https://localhost` (`capacitor://localhost` legacy), requiring `VITE_API_BASE_URL` pointing to Render HTTPS, `CORS_ORIGINS` adding `https://localhost`, and `COOKIE_SAME_SITE=none; COOKIE_SECURE=true` (or token fallback) in a future mobile auth review.
- **Dialer & SMS Intents:** [`sosDisplay.js`](file:///c:/Users/Divya/OneDrive/Desktop/safe/src/utils/sosDisplay.js) emits `tel:` and `sms:<phone>?body=...` URIs triggered only after explicit UI confirmation.
- **MapLibre GL JS:** Requires hardware-accelerated WebGL in Android System WebView (`ExploreMapCanvas.jsx` already includes clean fallback notice if WebGL is disabled).

---

## Testing & Verification Commands

```powershell
# Frontend lint & production build
npm run lint
npm run build

# Frontend automated unit tests
node --test "tests/*.test.js"

# Backend automated unit & Supertest integration tests
npm --prefix backend test

# Security dependency audits
npm audit --omit=dev
npm --prefix backend audit --omit=dev
```

---

## Known Limitations & Dependency Notes

- **Render Free Tier Cold Starts & Shared Egress IPs:** Free Render services sleep after 15 min inactivity (30–60s cold-start delay; `apiClient.js` enforces a 55s timeout and surfaces clear wake-up retry errors) and share dynamic outbound IPs unless upgraded to paid static IP egress (required if locking MongoDB Atlas strictly to backend IPs without `0.0.0.0/0`).
- **Vercel Proxy Timeout / Hobby Terms:** Vercel Hobby prohibits commercial usage and imposes function/edge request limits; proxying slow >10s–25s cold starts or Overpass lookups through Hobby serverless rewrites can hit edge timeouts during initial Render wake-up unless the backend is warm or called directly.
- **MongoDB Atlas Network Allowlist:** Live Atlas connections require an active (unpaused) cluster, reachable TCP `27017`, and explicitly allowlisted backend IP addresses in Atlas Network Access.
- **Resend Sandbox Restrictions:** With `onboarding@resend.dev`, external recipient delivery (OTPs to new users and SOS emails to external contacts) is rejected by Resend until a verified sender domain is configured.
- **No Automated SMS or Background Web Push:** SMS SOS options open `sms:` drafts on the user's device; automated SMS gateways and background push alerts are not integrated.
- **OpenStreetMap Data & Cloud Geocoding Constraints:** Public OpenStreetMap Nominatim (`HTTP 629`) and the public `photon.komoot.io` demo server restrict or drop shared cloud PaaS egress IPs (such as Render free-tier AWS Oregon nodes). For live hosted cloud geocoding without bypassing restrictions, configure a free `$0` API key (no credit card required) via `GEOAPIFY_API_KEY` (Geoapify: 3,000 req/day) and/or `LOCATIONIQ_API_KEY` (LocationIQ: 5,000 req/day); `GEOCODING_PROVIDERS` automatically prioritizes keyed cloud-permitted providers ahead of `photon,nominatim` while applying policy cooldowns. OSRM estimates travel duration without live traffic congestion; Overpass mirrors (`lz4.overpass-api.de`, `overpass-api.de`, `overpass.private.coffee`) are community-operated and subject to capacity limits, while business/hospital `opening_hours` coverage varies regionally (labeling missing schedules honestly as `Unknown`, and keeping unavailable Overpass data separate from zero amenities).
- **Browser Foreground GPS & Timer Constraints:** Web geolocation and check-in countdowns pause when the browser tab is closed, backgrounded, or the phone screen locks.
- **Consent & Non-Automatic Emergency Behavior:** Optional GPS snapshot defaults (`defaultShareLocationSnapshot: false`) remain opt-in only, and neither missed Journey check-ins nor Companion messages ever automatically dispatch emergency emails or dial `112`.
- **Account Deletion Workflow:** Submitting a deletion request persists `deletionRequest.status = 'REQUESTED'` on `UserPreferences` for review/audit rather than executing immediate cascading hard deletes across collections.
- **Backend Dependency & Security Audit (`mongoose@^9.13.6`):** Backend stores use `mongoose@9.13.6` (`mongodb@7.9.1`, `bson@7.4.0`), `{ returnDocument: 'after' }`, and async `.validate()`. Frontend `npm audit --omit=dev` reports **0 vulnerabilities**; backend `npm --prefix backend audit --omit=dev` reports **5 high-severity transitive advisories** in `resend@4.1.2 -> @react-email/render -> html-to-text -> htmlparser2 -> domutils` (upstream fix requires breaking major upgrade to `resend@6.51.0`). Requires Node `>=20.19.0`.

---

## Future Enhancements

- Native Android APK build & OS foreground-service location/notifications via Capacitor (`@capacitor/core` wrapper ready in `src/services/platform.js`).
- Custom verified sender domain in Resend plus optional transactional SMS provider (e.g., Twilio/MSG91) with opt-in delivery receipts.
- Dedicated email-change verification OTP flow for updating registered email addresses.
- Self-hosted regional OSRM/Nominatim/Overpass mirror for offline-resilient latency in India.
- Empirical calibration study validating TAMORSI v1 weights against multi-city human evaluations.
