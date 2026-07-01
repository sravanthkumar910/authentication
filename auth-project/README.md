# 🛡 AuthSystem — Full-Stack Authentication Platform

A complete authentication system with **4 working auth methods**, live APIs, and a real-time dashboard.

---

## ✨ Auth Methods

| Method | Description | Security Level |
|--------|-------------|----------------|
| **Magic Links** | Passwordless email token login | Popular |
| **Security Keys** | TOTP/2FA with QR code + backup codes | High Security |
| **Behavioral Auth** | Typing dynamics & device fingerprint | Advanced |
| **Adaptive Auth** | AI risk scoring with auto-MFA trigger | Enterprise |

---

## 🚀 Quick Start

### Prerequisites
- Node.js 16+
- MongoDB running on `localhost:27017`

### 1. Install Dependencies
```bash
cd server && npm install
cd ../client && npm install
```

### 2. Start MongoDB
```bash
mongod --dbpath /data/db
# OR with brew:
brew services start mongodb-community
```

### 3. Start Server (Terminal 1)
```bash
cd server
node index.js
# ✅ MongoDB Connected
# 🚀 Server running on port 5000
```

### 4. Start React Client (Terminal 2)
```bash
cd client
npm start
# Opens http://localhost:3000
```

---

## 🔌 API Reference

### Magic Link
```
POST /api/auth/magic-link/request   { email }
POST /api/auth/magic-link/verify    { token, email }
```

### Security Key (TOTP)
```
POST /api/auth/security-key/register  { email }
POST /api/auth/security-key/enable    { email, code }
POST /api/auth/security-key/login     { email, code } OR { email, backupCode }
```

### Behavioral Auth
```
POST /api/auth/behavioral/profile   { email, behaviorData }
POST /api/auth/behavioral/verify    { email, behaviorData }
```

### Adaptive Auth
```
POST /api/auth/adaptive/assess      { email }
POST /api/auth/adaptive/setup-mfa   { email }
POST /api/auth/adaptive/login       { email, mfaCode?, trustDevice? }
```

### Dashboard (JWT Protected)
```
GET  /api/dashboard/stats
GET  /api/dashboard/events?limit=20&method=magic-link
GET  /api/dashboard/users
GET  /api/dashboard/profile
POST /api/dashboard/logout
```

---

## 🧪 Test Flow

### Magic Link (Easiest)
1. Go to `/auth/magic-link`
2. Enter any email
3. Copy the demo magic URL shown on screen
4. Click it → redirects to `/dashboard`

### Security Key (TOTP)
1. Go to `/auth/security-key` → Setup New
2. Scan QR code with Google Authenticator or Authy
3. Enter 6-digit code to enable
4. Sign in with 6-digit TOTP code

### Behavioral
1. Go to `/auth/behavioral`
2. Enter email → type the sample text
3. Profile builds over 3+ logins (gets smarter)

### Adaptive
1. Go to `/auth/adaptive`
2. System scores your risk in real-time
3. Low risk = direct login; Medium+ = MFA required

---

## 📁 Project Structure

```
authsystem/
├── server/
│   ├── index.js              # Express app + MongoDB
│   ├── .env                  # Config
│   ├── models/
│   │   ├── User.js           # User schema (all auth fields)
│   │   └── AuthEvent.js      # Event log
│   ├── middleware/
│   │   └── auth.js           # JWT middleware
│   └── routes/
│       ├── magicLink.js      # Magic link API
│       ├── securityKey.js    # TOTP API
│       ├── behavioral.js     # Behavioral API
│       ├── adaptive.js       # Adaptive API
│       └── dashboard.js      # Dashboard API
└── client/
    └── src/
        ├── App.js            # Router
        ├── context/
        │   └── AuthContext.js
        ├── components/
        │   └── AuthLayout.js
        └── pages/
            ├── LandingPage.js
            ├── MagicLinkPage.js
            ├── MagicVerifyPage.js
            ├── SecurityKeyPage.js
            ├── BehavioralPage.js
            ├── AdaptivePage.js
            └── DashboardPage.js
```

---

## ⚙️ Environment Variables (server/.env)

```env
PORT=5000
MONGODB_URI=mongodb://localhost:27017/authsystem
JWT_SECRET=your_secret_here
CLIENT_URL=http://localhost:3000

# Real email (optional, Ethereal used for demo)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=you@gmail.com
SMTP_PASS=app_password
```

---

## 🏗 Tech Stack

- **Backend**: Node.js, Express, MongoDB (Mongoose)
- **Auth libs**: `jsonwebtoken`, `bcryptjs`, `speakeasy` (TOTP), `qrcode`, `nodemailer`
- **Frontend**: React 18, React Router v6, Recharts, Axios
- **Security**: Helmet, rate limiting, bcrypt hashing, JWT, brute-force lockout
