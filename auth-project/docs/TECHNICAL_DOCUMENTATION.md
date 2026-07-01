# AuthSystem (auth-project) — Technical Documentation

Version: 1.0 (code-derived)

> This document describes the full-stack authentication platform contained in `auth-project`.
> All details are based on the current repository code.

---

## 1. System Overview

AuthSystem is a demo full-stack authentication platform with four independent login methods:

1. **Magic Links (passwordless email token login)**
2. **Security Keys (TOTP/2FA)** using authenticator apps + backup codes
3. **Behavioral Auth** using typing dynamics / timing patterns + device fingerprint
4. **Adaptive Auth** using a risk scoring engine and requiring MFA depending on risk

A React UI lets you attempt each method. A protected dashboard displays:
- aggregated stats (last 24h/7d + average risk)
- recent auth events
- recent users

---

## 2. Repository Structure

```
auth-project/
├─ server/
│  ├─ index.js
│  ├─ package.json
│  ├─ middleware/
│  │  └─ auth.js
│  ├─ models/
│  │  ├─ User.js
│  │  └─ AuthEvent.js
│  └─ routes/
│     ├─ magicLink.js
│     ├─ securityKey.js
│     ├─ behavioral.js
│     ├─ adaptive.js
│     └─ dashboard.js
├─ client/
│  ├─ package.json
│  └─ src/
│     ├─ App.js
│     ├─ context/AuthContext.js
│     ├─ components/AuthLayout.js
│     ├─ pages/
│     │  ├─ LandingPage.js
│     │  ├─ MagicLinkPage.js
│     │  ├─ MagicVerifyPage.js
│     │  ├─ SecurityKeyPage.js
│     │  ├─ BehavioralPage.js
│     │  ├─ AdaptivePage.js
│     │  └─ DashboardPage.js
│     └─ ...
└─ docs/
   └─ TECHNICAL_DOCUMENTATION.md
```

---

## 3. Architecture

### 3.1 Backend (server)

- **Framework**: Express
- **Database**: MongoDB (Mongoose)
- **Auth token**: JWT stored client-side (localStorage) and sent via `Authorization: Bearer <token>`
- **Security headers**: `helmet()`
- **CORS**: restricts origin to `http://localhost:3000` and allows credentials

Server route wiring (in `server/index.js`):
- `/api/auth/magic-link`  → `routes/magicLink.js`
- `/api/auth/security-key` → `routes/securityKey.js`
- `/api/auth/behavioral` → `routes/behavioral.js`
- `/api/auth/adaptive` → `routes/adaptive.js`
- `/api/dashboard` → `routes/dashboard.js`

### 3.2 Frontend (client)

- **Routing**: React Router v6
- **Global auth state**: `AuthContext` in `src/context/AuthContext.js`
- **Protected routes**: Dashboard is guarded by presence of `user` in context.

### 3.3 Data model boundaries

- All auth method state is persisted in a single `User` document.
- All audit-like events (login success/fail, magic link request/login, etc.) are stored in `AuthEvent`.

---

## 4. Data Model (MongoDB/Mongoose)

### 4.1 `User` schema

File: `server/models/User.js`

Key fields (grouped by feature):

**Identity**
- `email` (unique, required, lowercase)
- `name`
- `avatar`
- `role`: `'user' | 'admin'` (default `'user'`)

**Magic Link**
- `magicToken` (string)
- `magicTokenExpiry` (Date)
- `magicLinkUsed` (boolean, default `false`)

**Security Key (TOTP/2FA)**
- `securityKeySecret` (TOTP secret base32 string)
- `securityKeyEnabled` (boolean, default `false`)
- `securityKeyBackupCodes` (array of bcrypt-hashed backup codes)

**Behavioral Auth**
- `behaviorProfile.typingSpeed` (number; running average)
- `behaviorProfile.mousePatterns` (array; currently unused by frontend)
- `behaviorProfile.keystrokeIntervals` (array of numbers; last N values kept)
- `behaviorProfile.sessionDurations` (array; currently unused by frontend)
- `behaviorProfile.loginTimes` (array of hours; last 20 kept)
- `behaviorProfile.deviceFingerprints` (array of strings)
- `behaviorProfile.profileBuilt` (boolean default false)
- `behaviorProfile.samplesCollected` (number default 0)

**Adaptive Auth**
- `adaptiveProfile.knownDevices`: array of `{ deviceId, deviceName, lastSeen, trusted }`
- `adaptiveProfile.knownLocations`: array of `{ ip, city, country, trusted }`
- `adaptiveProfile.riskScore` (number default 0)
- `adaptiveProfile.lastRiskEvent` (string)
- `adaptiveProfile.requiresMFA` (boolean default false)

**Sessions**
- `sessions`: array of `{ token, device, ip, createdAt, lastActive, authMethod }`

**Stats / Lockout**
- `totalLogins`, `lastLogin`, `lastLoginMethod`
- `failedAttempts` (used by Security Key lockout and also incremented in other flows)
- `isLocked`, `lockUntil`
- `isActive` (boolean)
- `createdAt`, `updatedAt` (updated on `save` via pre-save hook)

### 4.2 `AuthEvent` schema

File: `server/models/AuthEvent.js`

Fields:
- `userId` (ObjectId ref `User`)
- `email`
- `method`: one of `['magic-link','security-key','behavioral','adaptive']`
- `action`: free string (examples in code: request, login, fail, block)
- `success` (boolean)
- `ip`
- `userAgent`
- `riskScore` (number; used mainly in adaptive / behavioral failures)
- `details` (object)
- `timestamp` (Date, default now)

---

## 5. JWT Authentication Layer

File: `server/middleware/auth.js`

### 5.1 JWT generation

`generateToken(userId, method)`:
- Payload: `{ userId, method }`
- Signed with `JWT_SECRET` (env `JWT_SECRET` or default `supersecret_auth_key_2024`)
- `expiresIn: '7d'`

### 5.2 JWT verification middleware

`authMiddleware`:
- Reads `Authorization` header and extracts Bearer token.
- Verifies JWT signature and expiry.
- Loads `User` by `decoded.userId`.
- Rejects if user missing or `!user.isActive`.
- Attaches:
  - `req.user`
  - `req.userId`

Returned status on failure:
- **401** with `{ error: 'No token provided' }`, `{ error: 'Invalid token' }`, or `{ error: 'Token expired or invalid' }`.

---

## 6. Backend API Reference (code-derived)

### 6.1 Health

**GET** `/api/health`
- Response: `{ status: 'ok', timestamp }`

---

## 6.2 Magic Link

File: `server/routes/magicLink.js`

### (A) Request a magic link

**POST** `/api/auth/magic-link/request`

Request body:
- `email` (string, required)
- `name` (string, optional; used to create a new user)

Behavior:
1. Normalize email: trim + lowercase.
2. Find or create user.
3. Generate cryptographic token:
   - `crypto.randomBytes(32).toString('hex')`
4. Set:
   - `magicToken = token`
   - `magicTokenExpiry = now + 15 minutes`
   - `magicLinkUsed = false`
5. Persist user.
6. Write `AuthEvent` with action `request`.
   - **AuthEvent failure is swallowed** (endpoint still returns success).
7. Send email via Nodemailer.
   - Uses `nodemailer.createTestAccount()` and Ethereal defaults if SMTP env vars are absent.
   - Email errors are swallowed and it returns the generated `magicUrl` for demo usage.

Success response (typical):
- `{ success: true, message, previewUrl?, magicUrl, demo: true }`

Errors:
- **400** `{ error: 'Email is required' }` if missing/invalid email
- **500** `{ error: 'Failed to generate magic link' }` on unexpected failures

### (B) Verify magic link

**POST** `/api/auth/magic-link/verify`

Request body:
- `token` (string, required)
- `email` (string, required)

Behavior:
1. Find user by `{ email, magicToken: token }`.
2. Reject if:
   - user not found → **401** `Invalid magic link`
   - `magicLinkUsed === true` → **401** `Magic link already used`
   - token expired → **401** `Magic link expired`
3. Mark token used:
   - `magicLinkUsed = true`
   - `magicToken = null`
4. Update user stats:
   - `totalLogins += 1`
   - `lastLogin = now`
   - `lastLoginMethod = 'magic-link'`
5. Create JWT and append to `user.sessions`.
6. Write `AuthEvent` with action `login` success.

Success response:
- `{ success: true, token: <jwt>, user: { id, email, name, role } }`

Errors:
- **400** if token/email missing
- **401** for invalid/used/expired token
- **500** `{ error: 'Verification failed' }`

### (C) Magic link status (JWT protected)

**GET** `/api/auth/magic-link/status`
- Protected by `authMiddleware`
- Response: `{ authenticated: true, method: 'magic-link', user: req.user }`

---

## 6.3 Security Key (TOTP + Backup Codes)

File: `server/routes/securityKey.js`

> Note: The file implements the full flow.

### (A) Register (generate TOTP secret + QR + backup codes)

**POST** `/api/auth/security-key/register`

Request body:
- `email` (string, required)
- `name` (string, optional)

Behavior:
1. Find or create user.
2. Generate TOTP secret:
   - `speakeasy.generateSecret({ name: `AuthSystem (${email})`, issuer: 'AuthSystem' })`
3. Store `user.securityKeySecret = secret.base32`
4. Generate 8 backup codes:
   - each is `crypto.randomBytes(4).toString('hex').toUpperCase()`
5. Hash backup codes with bcrypt (salt rounds = 10) and store in `user.securityKeyBackupCodes`.
6. Generate QR code data URL for `secret.otpauth_url`.

Response:
- `{ success: true, secret: base32, qrCode: dataUrl, backupCodes, message }`

Errors:
- **400** `{ error: 'Email required' }`
- **500** `{ error: 'Registration failed' }`

### (B) Enable (verify first TOTP code)

**POST** `/api/auth/security-key/enable`

Request body:
- `email` (required)
- `code` (required; first TOTP code)

Behavior:
1. Load user.
2. Reject if setup not started (no `securityKeySecret`).
3. Verify TOTP:
   - `speakeasy.totp.verify({ secret, encoding:'base32', token: code, window: 2 })`
4. If verified:
   - `securityKeyEnabled = true`
   - Write `AuthEvent` action `enable`

Responses:
- Success: `{ success: true, message }`

Errors:
- **400** missing params
- **404** `Setup not started. Call /register first.`
- **401** invalid code
- **500** `Enable failed`

### (C) Login (TOTP or backup code)

**POST** `/api/auth/security-key/login`

Request body supports either:
- `email` + `code` (TOTP)
**or**
- `email` + `backupCode` (backup)

Behavior:
1. Load user by `email`.
2. Reject if:
   - user missing → **404** `User not found`
   - `!securityKeyEnabled` → **400** `Security key not enabled`
3. Lockout check:
   - if `user.isLocked && user.lockUntil > now` → **423**
4. Verify:
   - If `code` provided: verify TOTP with `window: 2`.
   - Else if `backupCode` provided:
     - compare against bcrypt-hashed list
     - if match: mark verified and **splice used code** out of array
5. Failure handling:
   - `failedAttempts += 1`
   - if `failedAttempts >= 5`:
     - `isLocked = true`
     - `lockUntil = now + 30 minutes`
   - Write `AuthEvent` action `fail` success:false
   - Return **401** with remaining attempts
6. Success handling:
   - reset lockout fields
   - `totalLogins += 1`
   - set last login fields
   - issue JWT and push into `user.sessions`
   - Write `AuthEvent` action `login` success:true

Success response:
- `{ success: true, token, user: {id,email,name,role} }`

Errors:
- **400**, **401**, **404**, **423** depending on failure
- **500** `{ error: 'Login failed' }`

### (D) Status (JWT protected)

**GET** `/api/auth/security-key/status`
- Response:
  - `{ enabled: req.user.securityKeyEnabled, backupCodesLeft: <count> }`

---

## 6.4 Behavioral Auth

File: `server/routes/behavioral.js`

### (A) Update / build profile (behavior submission)

**POST** `/api/auth/behavioral/profile`

Request body:
- `email`
- `behaviorData`

Expected `behaviorData` fields (frontend supplies these on /verify, but this endpoint expects the same overall shape):
- `typingSpeed`
- `keystrokeIntervals` (array)
- `deviceFingerprint`

Behavior:
- If user missing, create it.
- Update running average for `typingSpeed`.
- Append keystroke intervals (keep last 50).
- Add device fingerprint if new.
- Push `loginTimes` (hours) capped at 20.
- Increment `samplesCollected`.
- Set `profileBuilt` once `samplesCollected >= 3`.

Response:
- success + `samplesCollected` + `profileBuilt` + message.

### (B) Verify / authenticate using behavioral analysis

**POST** `/api/auth/behavioral/verify`

Request body:
- `email`
- `behaviorData`

Behavior:
1. Load or create user.
2. Compute behavioral score via `calculateBehaviorScore(profile, currentBehavior)`.
   - If profile not built or fewer than 3 samples: returns fixed baseline:
     - `{ score: 75, profileBuilt: false }`
   - When profile built:
     - Deviation in typingSpeed can reduce score (thresholds ~0.3, 0.5)
     - Keystroke interval average deviation reduces score (thresholds ~0.4, 0.6)
     - Unknown device fingerprint reduces score
     - Unusual login hour reduces score if login hour differs by > 8 hours
3. Threshold:
   - `THRESHOLD = 50`
   - `success = score >= THRESHOLD`
4. If success, update behavioral profile with current data (same rules as /profile, plus sample increments).
5. Always write `AuthEvent`:
   - action `login` success true, else action `fail` success false
   - riskScore logged as `100 - score`
6. On failure: respond **401** with `error`, `score`, `reasons`, `threshold`.
7. On success: respond **200** with token + profile info.

Success response:
- `{ success: true, token, score, profileBuilt, user, message, reasons }`

### (C) Profile status (JWT protected)

**GET** `/api/auth/behavioral/profile-status`
- Response:
  - `{ profileBuilt, samplesCollected, typingSpeed, devicesTracked }`

---

## 6.5 Adaptive Auth (Risk Engine + MFA)

File: `server/routes/adaptive.js`

### Risk scoring: `calculateRiskScore(user, req)`

Risk inputs:
- **Device**: hashes `userAgent` with MD5 and compares against `user.adaptiveProfile.knownDevices.deviceId`
  - unknown device: +30
  - known but untrusted: +10
- **IP/location**: checks if `ip` exists in `knownLocations`.
  - unknown IP/location: +25
  - known but untrusted: +5
- **Recent failed attempts**
  - `failedAttempts >= 3` → +20
  - `>= 1` → +5
- **Unusual login hour**
  - hour between 1 and 5 → +15
- **Account age**
  - created < 1 day ago → +10

Risk is capped at 100.

### Risk levels: `getRiskLevel(score)`
- `< 25` → low → action `allow`
- `< 50` → medium → action `challenge`
- `< 75` → high → action `mfa_required`
- `>= 75` → critical → action `block`

---

### (A) Initial assess

**POST** `/api/auth/adaptive/assess`

Request body:
- `email`

Behavior:
1. Load or create user.
2. Compute risk score/flags.
3. Return risk level + recommended action.

Response:
- `{ success: true, riskScore, riskLevel, riskLabel, requiredAction, flags, requiresMFA, isBlocked, deviceId }`

---

### (B) Setup MFA (TOTP secret generation if missing)

**POST** `/api/auth/adaptive/setup-mfa`

Request body:
- `email`

Behavior:
- If user lacks `securityKeySecret`:
  - generate TOTP secret + QR code
  - store secret in user
  - return `{ needsSetup: true, secret, qrCode }`
- Else:
  - `{ needsSetup: false, message: 'MFA already configured' }`

> Note: It sets `securityKeySecret` but does not explicitly enable `securityKeyEnabled` in this route.

---

### (C) Adaptive login

**POST** `/api/auth/adaptive/login`

Request body:
- `email`
- `mfaCode` (optional)
- `trustDevice` (optional boolean)

Behavior:
1. Load/create user.
2. Compute risk + level.
3. If **critical** (`risk.action === 'block'`):
   - write `AuthEvent` action `block` success:false
   - return **403** with error, riskScore, flags.
4. If `riskScore >= 25`:
   - MFA required
   - if no `mfaCode`:
     - respond **200** with `{ requiresMFA: true, needsMFASetup: !user.securityKeySecret, ... }`
   - if `!user.securityKeySecret`: return **400** `MFA not configured...`
   - verify TOTP with `speakeasy.totp.verify(... window:2)`
   - if invalid:
     - `user.failedAttempts += 1`
     - save
     - return **401** with attemptsLeft
5. On success:
   - reset `failedAttempts`
   - increment `totalLogins`, set last login fields
   - update trusted device list using calculated `deviceId`
     - if device exists and `trustDevice` is true → mark trusted
     - else add new device entry with trusted state
   - update known location list for IP
   - persist `adaptiveProfile.riskScore`
   - issue JWT and append to `sessions`
   - write `AuthEvent` action `login` success:true

Success response:
- `{ success: true, token, riskScore, riskLevel, flags, user, message }`

---

### (D) Trust device (JWT protected)

**POST** `/api/auth/adaptive/trust-device`

Request body:
- `deviceId`

Behavior:
- Finds device in `req.user.adaptiveProfile.knownDevices` and marks `trusted=true`.

Response:
- `{ success: true, message: 'Device trusted' }`

---

## 6.6 Dashboard (JWT Protected)

File: `server/routes/dashboard.js`

All dashboard routes require `authMiddleware`.

### (A) Overall stats

**GET** `/api/dashboard/stats`

Response:
- `totalUsers`
- `totalEvents`
- `recentLogins` (logins in last 24h)
- `failedLogins` (failed logins in last 24h)
- `successRate`: computed from recent logins/(logins+failed)
- `methodBreakdown`: `{ [method]: count }` from last 7d successful logins
- `dailyLogins`: array of `{ _id: 'YYYY-MM-DD', count }` (last 7d)
- `avgRiskScore`: average of `riskScore` over events in last 7d

Implementation note:
- The code uses `AuthEvent.countDocuments` and `AuthEvent.aggregate`.
- `successRate` is stringified via `.toFixed(1)`.

### (B) Recent events list

**GET** `/api/dashboard/events?limit=20&method=<method>&success=<true|false>`

Query params:
- `limit` (number, default 20)
- `method` (optional)
- `success` (optional string; converted: `success === 'true'`)

Response:
- `{ events: [...] }` sorted by `timestamp desc`.

### (C) Users list

**GET** `/api/dashboard/users`

Response:
- `{ users: [...] }` limited to 50, sorted by `lastLogin desc`.
- Selected fields include:
  - `email`, `name`, `totalLogins`, `lastLogin`, `lastLoginMethod`
  - `securityKeyEnabled`, `isLocked`, `createdAt`
  - `behaviorProfile.profileBuilt`, `behaviorProfile.samplesCollected`
  - `adaptiveProfile.riskScore`

### (D) Current profile

**GET** `/api/dashboard/profile`

Response:
- The server returns `req.user.toObject()` with sensitive fields removed:
  - deletes `securityKeySecret`, `securityKeyBackupCodes`, `magicToken`

Response:
- `{ user: <sanitized-user> }`

### (E) Logout

**POST** `/api/dashboard/logout`

Behavior:
- Reads JWT from `Authorization` header.
- Filters `req.user.sessions` removing the current token.
- Saves user.

Response:
- `{ success: true, message: 'Logged out' }`

---

## 7. Frontend Technical Flow

### 7.1 AuthContext

File: `client/src/context/AuthContext.js`

Core behavior:
- Stores JWT token in `localStorage` under `auth_token`.
- When token is present:
  - sets `axios.defaults.headers.common['Authorization'] = Bearer <token>`
  - calls `/api/dashboard/profile` to get the user.
- `logout()`:
  - POST `/api/dashboard/logout`
  - remove token and clear axios default auth header.

### 7.2 Client routing

File: `client/src/App.js`

Routes:
- `/` → LandingPage (or redirect to `/dashboard` if already authenticated)
- `/auth/magic-link` → MagicLinkPage
- `/auth/magic-link/verify` → MagicVerifyPage (parses URL params and verifies)
- `/auth/security-key` → SecurityKeyPage
- `/auth/behavioral` → BehavioralPage
- `/auth/adaptive` → AdaptivePage
- `/dashboard` → ProtectedRoute (checks user existence)

### 7.3 Method-specific pages

#### Magic Link
- Page: `MagicLinkPage.js`
  - POST `/api/auth/magic-link/request` with `{ email }`
  - shows `magicUrl` in demo mode
- Verify page: `MagicVerifyPage.js`
  - extracts `token` and `email` from query params
  - POST `/api/auth/magic-link/verify`
  - on success: `AuthContext.login()` then navigates to `/dashboard`

#### Security Keys (TOTP)
- Page: `SecurityKeyPage.js`
  - Step 1: POST `/api/auth/security-key/register`
  - Step 2: POST `/api/auth/security-key/enable` with `code`
  - Step 3: POST `/api/auth/security-key/login` using either:
    - `{ email, code }` (TOTP)
    - OR `{ email, backupCode }`

#### Behavioral Auth
- Page: `BehavioralPage.js`
  - Collects keystroke intervals and typing speed.
  - Sends to POST `/api/auth/behavioral/verify` with:
    - `behaviorData.typingSpeed`, `behaviorData.keystrokeIntervals`, `behaviorData.deviceFingerprint`, `behaviorData.loginHour`.

#### Adaptive Auth
- Page: `AdaptivePage.js`
  - Step 1: POST `/api/auth/adaptive/assess` with `{ email }`
  - If MFA required:
    - it either moves to a phase where it requests OTP
    - and may call `/api/auth/adaptive/setup-mfa` if needed
  - Final step:
    - POST `/api/auth/adaptive/login` with `{ email, trustDevice, mfaCode? }`

---

## 8. Operational Setup

### 8.1 Prerequisites
- Node.js compatible with dependencies
- MongoDB running locally (default `mongodb://localhost:27017/authsystem`)

### 8.2 Environment variables

The backend loads `dotenv`.
Common variables referenced in code:
- `PORT` (default 5000)
- `MONGODB_URI` (default `mongodb://localhost:27017/authsystem`)
- `JWT_SECRET` (default `supersecret_auth_key_2024`)
- `CLIENT_URL` (default `http://localhost:3000`)

Email (SMTP):
- `SMTP_HOST`
- `SMTP_PORT`
- `SMTP_USER`
- `SMTP_PASS`

If SMTP variables are absent, magic link request uses Ethereal via `nodemailer.createTestAccount()`.

### 8.3 Run locally

From repo root `auth-project/`:

1) Install dependencies
- `cd server && npm install`
- `cd ../client && npm install`

2) Start server
- `cd server && node index.js`

3) Start client
- `cd client && npm start`

---

## 9. Security Notes & Known Limitations (code-derived)

This section documents observed implementation properties.

### 9.1 JWT token management
- JWT is stored in `localStorage` and reused for subsequent requests.
- Server does not validate session membership on each request; it only validates JWT signature + user exists and `user.isActive`.
- Logout removes token from `user.sessions`, but auth middleware does not consult `user.sessions` to accept/reject requests.

### 9.2 Magic link replay protection
- Replay is mitigated by:
  - `magicLinkUsed` boolean
  - `magicToken = null` after successful verification
  - expiry check (`magicTokenExpiry`)

### 9.3 Security Key lockout
- Lockout is enforced in `/security-key/login` with:
  - max 5 failed attempts before lock
  - lock duration: 30 minutes

### 9.4 Adaptive Auth risk logic
- Risk scoring is deterministic heuristics based on:
  - user-agent md5 device id
  - IP string matching
  - failedAttempts counter
  - account age
  - hour of day

### 9.5 Behavioral Auth scoring
- Baseline score is high until enough samples are collected (`samplesCollected >= 3`).
- On successful behavioral authentication, profile is updated and `samplesCollected` grows.

### 9.6 Backup code handling
- Backup codes are returned in plaintext only during registration.
- They are stored hashed in DB.
- When a backup code is used, it is removed from the hashed backup list.

---

## 10. Endpoint Summary (Quick Table)

### Magic link
- `POST /api/auth/magic-link/request`
- `POST /api/auth/magic-link/verify`
- `GET  /api/auth/magic-link/status`

### Security keys
- `POST /api/auth/security-key/register`
- `POST /api/auth/security-key/enable`
- `POST /api/auth/security-key/login`
- `GET  /api/auth/security-key/status`

### Behavioral
- `POST /api/auth/behavioral/profile`
- `POST /api/auth/behavioral/verify`
- `GET  /api/auth/behavioral/profile-status`

### Adaptive
- `POST /api/auth/adaptive/assess`
- `POST /api/auth/adaptive/setup-mfa`
- `POST /api/auth/adaptive/login`
- `POST /api/auth/adaptive/trust-device` (JWT protected)

### Dashboard
- `GET  /api/dashboard/stats`
- `GET  /api/dashboard/events`
- `GET  /api/dashboard/users`
- `GET  /api/dashboard/profile`
- `POST /api/dashboard/logout`

---

## 11. Appendix: How to Extend

Typical extension points:
- Add new method:
  - create new `routes/<method>.js`
  - extend `User` schema
  - extend dashboard method breakdown and UI
- Strengthen session invalidation:
  - update `authMiddleware` to check whether JWT exists in `user.sessions`
  - enforce `lastActive` updates / refresh policies
- Add rate limiting:
  - use `express-rate-limit` (dependency is present) on auth routes

---

## 12. References (in-repo)

- `server/index.js`
- `server/middleware/auth.js`
- `server/models/User.js`
- `server/models/AuthEvent.js`
- `server/routes/*`
- `client/src/App.js`
- `client/src/context/AuthContext.js`
- `client/src/pages/*`

