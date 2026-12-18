# Google Play Data Safety — Street Quest (cheat sheet)

Answers are based on the current codebase (`apps/mobile`, Supabase auth/schema/sync).  
Support contact: `rageshramson@gmail.com`.

**App:** Street Quest (`app.streetquest.mobile`)  
**Developer:** Brightsoft LLC  
**Privacy policy URL:** host `public-pages/privacy/`  
**Account deletion URL:** host `public-pages/delete-account/`

---

## Does your app collect or share any of the required user data types?

**Yes** — the app collects account and location data required for core functionality.

---

## Data security

| Question | Answer |
|----------|--------|
| Data is encrypted in transit | **Yes** (HTTPS/TLS to Supabase; map/Nominatim over HTTPS) |
| Users can request that data be deleted | **Yes** (web deletion page + email to `rageshramson@gmail.com`; in-app **Sign out** on **You** tab stops sync but permanent delete is via the web/email flow) |

---

## Data collection & sharing overview

| Practice | Answer |
|----------|--------|
| Sold to third parties | **No** |
| Shared for advertising / ads personalization | **No** (no ad SDKs) |
| Used for fraud prevention / security / compliance | **No** as a declared primary purpose in-app (auth is account management) |
| Collected ephemerally only | **No** (location history is stored on device and in Supabase) |

**Third parties that process data to run the app (service providers, not “sale”):**

- **Supabase** — auth + stored location/coverage
- **Google** — only if user chooses Google sign-in (OAuth)
- **OpenFreeMap / MapLibre tile stack** — map tiles (typically IP)
- **OpenStreetMap Nominatim** — reverse geocode for neighborhood labels (coordinates)

No Firebase Analytics, Amplitude, Segment, Sentry, or ad networks appear in `apps/mobile/package.json`.

---

## Data types to declare

### Personal info

| Data type | Collected? | Shared? | Required / Optional | Purposes |
|-----------|------------|---------|---------------------|----------|
| **Email address** | **Yes** | **Yes** — shared with **Supabase** (and **Google** if Google sign-in) as service providers; **not** shared for ads | **Required** to create/use an account | **App functionality**, **Account management** |
| **User IDs** | **Yes** (Supabase Auth UUID) | **Yes** — with Supabase (service provider); not for ads | **Required** | **App functionality**, **Account management** |
| **Name** | **Yes** (display name) | **Yes** — stored via Supabase profile; not for ads | **Optional** at product level if Google supplies metadata; collected at email signup | **Account management**, **App functionality** |
| **Address / phone / race / etc.** | **No** | — | — | — |

### Location

| Data type | Collected? | Shared? | Required / Optional | Purposes |
|-----------|------------|---------|---------------------|----------|
| **Precise location** | **Yes** (GPS lat/lng, accuracy, optional altitude/speed, timestamps; foreground + **background**) | **Yes** — uploaded to **Supabase** for the user’s own map/history; coordinates also sent to **Nominatim** when resolving neighborhood names | **Required** for core map logging (app is not useful without it); user can deny OS permission | **App functionality** |
| **Approximate location** | **Yes** (coarse permission on Android; also inherent in H3 cells / map viewport) | **Yes** — same backend path as coverage derived from precise points; not for ads | Same as precise for product purpose | **App functionality** |

### App activity / diagnostics / financial / photos / etc.

| Data type | Collected? | Notes |
|-----------|------------|-------|
| App interactions / in-app search history (as Play “App activity”) | **No** as a cloud analytics product | Local UI only |
| Crash logs / diagnostics uploaded | **No** dedicated crash SDK | |
| Device or other IDs for ads | **No** | |
| Battery / network type | **On-device only** to defer large syncs — **do not** declare as collected cloud data | Not sent to Supabase in code |
| Motion / activity recognition | **No** — `ACTIVITY_RECOGNITION` is blocked and not used | No Health apps declaration needed |

---

## Purpose checklist (for each collected type above)

Use only:

- ✅ **App functionality**
- ✅ **Account management**

Do **not** check (unless you later add the feature):

- Advertising or marketing  
- Analytics / personalization beyond core map  
- Fraud prevention (unless you add dedicated tooling and want to declare it)  
- Developer communications (unless you start email newsletters)

---

## Account deletion (Play “Data deletion” / store listing)

| Item | Value |
|------|--------|
| Deletion offered? | **Yes** |
| In-app path today | **You** tab → **Sign out** (stops session). Permanent delete via support email / hosted deletion page |
| Web URL (no login) | Your hosted `public-pages/delete-account/` |
| Timeline stated on page | Within **30 days** after verification |

---

## Permissions that support the Data safety story

From `apps/mobile/app.json`:

- `ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION`
- `ACCESS_BACKGROUND_LOCATION`
- Foreground service location
- iOS location always/when-in-use usage strings
- `ACTIVITY_RECOGNITION` is **blocked** (`android.blockedPermissions`); iOS motion usage is disabled

---

## Quick review tips

1. Publish privacy + deletion pages on HTTPS and paste those URLs into Play Console.  
2. If you later add in-app **Delete account**, update both HTML pages and this cheat sheet.  
3. If you add analytics/ads, re-audit `package.json` and revise Data safety + privacy policy.
