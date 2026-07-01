# 🔐 FaceAuth Pro — Complete Face Authentication System

**Python · Flask · OpenCV DNN · LBPH · HOG · MongoDB · JWT**

A production-ready biometric authentication system using OpenCV's built-in
face APIs — no dlib or external model downloads required out of the box.

---

## 📁 Project Structure

```
faceauth_pro/
├── app.py                            # Flask entry point — run this
├── .env                              # Config (edit before running)
├── requirements.txt
├── test_all_apis.py                  # Full API test suite
│
├── models/
│   └── face_models/
│       ├── deploy.prototxt           # DNN face detector architecture
│       └── face_detector.caffemodel  # Pre-trained SSD weights (11 MB)
│
├── encodings/                        # Per-user .npy face encoding cache
│
├── backend/
│   ├── db.py                         # MongoDB connection
│   ├── models/
│   │   ├── user.py                   # User CRUD + face storage
│   │   └── log.py                    # Auth audit log
│   ├── routes/
│   │   ├── auth.py                   # All auth APIs (11 endpoints)
│   │   └── user.py                   # Profile APIs (7 endpoints)
│   ├── middleware/
│   │   └── auth.py                   # JWT guard decorator
│   └── utils/
│       └── face_engine.py            # Complete face recognition engine
│
└── frontend/
    └── templates/
        └── index.html                # Full webcam UI
```

---

## ⚡ Quick Start

### Prerequisites
- Python 3.9+
- MongoDB running on `localhost:27017`

### 1. Start MongoDB
```bash
# Linux/macOS
mongod --dbpath /data/db

# macOS Homebrew
brew services start mongodb-community

# Windows
"C:\Program Files\MongoDB\Server\7.0\bin\mongod.exe" --dbpath "C:\data\db"
```

### 2. Setup & Run
```bash
cd faceauth_pro
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
python app.py
```

Open **http://localhost:5000**

---

## 🧠 Face Recognition Engine

### How It Works

```
Image Input
    │
    ▼
DNN Face Detector (res10_300x300_ssd)
    │  confidence ≥ 0.6
    │  fallback → Haar Cascade
    ▼
Face ROI Extraction (+ 20% padding)
    │
    ▼
Preprocessing
    │  resize to 64×64
    │  CLAHE equalisation (lighting normalisation)
    ▼
HOG Descriptor  →  N-dimensional vector
    │
    ▼
Mean-pooling → 128-d encoding
    │
    ▼
L2 normalisation
    │
    ▼
MongoDB storage (list[float], 128 values)
```

### Matching Algorithm

```
Cosine Similarity = dot(A, B) / (|A| × |B|)
Match if cosine_similarity ≥ 0.75 (configurable)

Also computes Euclidean distance for secondary confidence metric.
Best match across all registered users is selected.
```

### Detectors

| Detector | Speed | Accuracy | Used when |
|----------|-------|----------|-----------|
| DNN SSD (res10) | Fast | High | Primary (always tried first) |
| Haar Cascade | Fast | Medium | Fallback if DNN finds nothing |

---

## 🔌 Complete API Reference

### Auth Endpoints

#### POST `/api/auth/register`
Create a new account.
```json
// Request
{ "username": "nallamangala", "email": "n@example.com",
  "password": "secret123", "full_name": "Nallamangala" }

// Response 201
{ "success": true, "message": "Registration successful! 🎉",
  "access_token": "eyJ...", "refresh_token": "eyJ...",
  "user": { "id": "...", "username": "nallamangala", ... } }
```

#### POST `/api/auth/login`
Password login → JWT tokens.
```json
// Request
{ "email_or_username": "nallamangala", "password": "secret123" }

// Response 200
{ "success": true, "access_token": "eyJ...", "user": {...} }
```

#### POST `/api/auth/login-face`
Biometric face login → JWT tokens.
```
// Multipart:
Content-Type: multipart/form-data
image: <file>

// OR JSON base64:
{ "image": "data:image/jpeg;base64,/9j/..." }

// Response 200
{ "success": true, "access_token": "eyJ...",
  "user": {...}, "match_confidence": 0.912 }
```

#### POST `/api/auth/register-face`  🔒 JWT
Register face for the authenticated user.
```
Authorization: Bearer <token>
Content-Type: multipart/form-data
image: <file>
```

#### DELETE `/api/auth/remove-face`  🔒 JWT
Remove registered face data.

#### POST `/api/auth/refresh`  🔒 Refresh JWT
Get a new access token.
```
Authorization: Bearer <refresh_token>
```

#### GET `/api/auth/me`  🔒 JWT
Get current user profile.

#### POST `/api/auth/logout`  🔒 JWT
Logout (client should discard token).

#### POST `/api/auth/change-password`  🔒 JWT
```json
{ "old_password": "current", "new_password": "newone" }
```

#### GET `/api/auth/face-status`  🔒 JWT
Check face registration status.

#### POST `/api/auth/detect-faces`  (public)
Count faces in an image — used for pre-registration validation.
```json
// Response
{ "face_count": 1, "status": "ok", "ready_for_registration": true }
```

---

### User Endpoints

#### GET `/api/users/profile`  🔒 JWT
Get user profile.

#### PUT `/api/users/profile`  🔒 JWT
```json
{ "full_name": "New Name" }
```

#### GET `/api/users/login-history?limit=20`  🔒 JWT
Authentication audit log.

#### GET `/api/users/stats`  🔒 JWT
Login statistics (total, face, password counts).

#### GET `/api/users/all?skip=0&limit=50`  🔒 JWT
List all users.

#### DELETE `/api/users/delete`  🔒 JWT
```json
{ "password": "confirm-with-password" }
```

#### PUT `/api/users/deactivate`  🔒 JWT
Deactivate account.

---

### System Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/health` | Health check + DB status |
| GET | `/api` | API index + all endpoints |

---

## 📦 MongoDB Schema

### `users` collection
```json
{
  "_id":             "ObjectId",
  "username":        "nallamangala",
  "email":           "n@example.com",
  "password_hash":   "$2b$12$...",
  "full_name":       "Nallamangala",
  "face_encoding":   [0.123, -0.456, ...],  // 128 floats or null
  "face_registered": true,
  "face_method":     "dnn_hog",
  "is_active":       true,
  "login_count":     12,
  "created_at":      "2024-01-01T00:00:00Z",
  "last_login":      "2024-01-15T10:30:00Z",
  "updated_at":      "2024-01-15T10:30:00Z"
}
```

### `logs` collection
```json
{
  "_id":        "ObjectId",
  "user_id":    "ObjectId",
  "username":   "nallamangala",
  "method":     "face",
  "success":    true,
  "ip":         "127.0.0.1",
  "user_agent": "Mozilla/5.0...",
  "note":       "Match score=0.912",
  "timestamp":  "2024-01-15T10:30:00Z"
}
```

---

## 🧪 Run API Tests

```bash
# Terminal 1 – start server
python app.py

# Terminal 2 – run tests
python test_all_apis.py
```

---

## ⚙️ Configuration (`.env`)

| Variable | Default | Description |
|----------|---------|-------------|
| `MONGO_URI` | `mongodb://localhost:27017/` | MongoDB URI |
| `MONGO_DB_NAME` | `faceauth_db` | Database name |
| `JWT_SECRET_KEY` | *(change this!)* | JWT signing key |
| `DNN_CONFIDENCE` | `0.6` | Face detection threshold (0–1) |
| `LBPH_THRESHOLD` | `80` | LBPH match sensitivity |
| `PORT` | `5000` | Flask port |
| `MAX_IMAGE_MB` | `10` | Max upload size |

---

## 🔒 Security Notes

- Passwords hashed with **bcrypt** (cost=12)
- Face stored as **128-d float descriptor** — raw images never saved
- JWT with configurable expiry (default 1hr access, 7d refresh)
- All auth events logged to MongoDB with IP + user agent
- CORS enabled for API routes
