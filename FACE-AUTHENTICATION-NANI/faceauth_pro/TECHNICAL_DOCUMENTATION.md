# FaceAuth Pro — Technical Documentation

## 1. Overview
FaceAuth Pro is a Flask-based biometric authentication backend that supports:
- User registration and password login
- JWT-based authentication (access + refresh tokens)
- Face registration and face login using **DeepFace** embeddings, with **OpenCV/HOG** fallback
- Audit logging (login history, stats)
- MongoDB persistence

## 1.1 Project working process (end-to-end)
1. **Start services**: Run MongoDB and the Flask API (`python app.py`).
2. **Create user**:
   - `POST /api/auth/register`
3. **Login with password**:
   - `POST /api/auth/login` → returns `access_token` and `refresh_token`.
4. **(Optional) Check face pipeline**:
   - `POST /api/auth/detect-faces` (public) → verifies your image quality and whether DNN/Haar can detect a face.
5. **Register face** (requires JWT):
   - `POST /api/auth/register-face` (upload image) → stores face embedding in MongoDB.
6. **Face login** (no JWT):
   - `POST /api/auth/login-face` (upload image) → compares embedding vs registered users → if matched, returns new JWT.
7. **Manage account** (requires JWT):
   - `GET/PUT /api/users/profile`, login history/stats, deactivate/delete.
8. **Remove face**:
   - `DELETE /api/auth/remove-face` (requires JWT) → clears stored embedding.

## 1.2 What “working” means for face APIs
- `detect-faces` works when the API can decode the image and detect **1** face.
- `register-face` works when the API can produce an embedding and save it.
- `login-face` works when the embedding from the uploaded image matches the saved embedding and JWT is returned.


## 2. Architecture

### 2.1 Components
- **Flask App**: `app.py`
- **API Routes**:
  - `backend/routes/auth.py` (authentication + face endpoints)
  - `backend/routes/user.py` (profile + audit + admin)
- **JWT Middleware**: `backend/middleware/auth.py`
- **MongoDB Layer**:
  - Connection: `backend/db.py`
  - Data model: `backend/models/user.py`
  - Audit logs: `backend/models/log.py`
- **Face Engines**:
  - DeepFace embedding + matching: `backend/utils/deepface_engine.py`
  - OpenCV face detection + HOG encoding + matching: `backend/utils/face_engine.py`

### 2.2 Request flow (Face Login)
1. Client uploads image to `POST /api/auth/login-face`.
2. Backend decodes image bytes from either:
   - `multipart/form-data` field `image`, or
   - JSON base64 field `image`.
3. Backend tries embedding generation with **DeepFace**.
4. If DeepFace fails, backend falls back to **OpenCV/HOG** embedding.
5. Backend loads candidate users with a registered face from MongoDB.
6. Best match is selected using the corresponding matching strategy.
7. If matched, backend issues JWT tokens and returns match confidence.

## 3. Environment & Configuration

### 3.1 `.env` variables (used by code)
Common variables:
- `MONGO_URI` (default: `mongodb://localhost:27017/`)
- `MONGO_DB_NAME` (default: `faceauth_db`)
- `SECRET_KEY` (default: `dev-flask-secret`)
- `JWT_SECRET_KEY` (default: `dev-jwt-secret`)
- `PORT` (default: `5000`)
- `FLASK_DEBUG` (default: `true`)
- `MAX_IMAGE_MB` (default: `10`) used for Flask `MAX_CONTENT_LENGTH`

DeepFace variables:
- `DEEPFACE_MODEL` (default: `Facenet512`)
- `DEEPFACE_DISTANCE_METRIC` (default: `cosine`)
- `DEEPFACE_DETECTOR_BACKEND` (default: `opencv`)
- `DEEPFACE_THRESHOLD` (default: `0.4`) interpreted as a **distance upper bound** for matching.

OpenCV/HOG variables:
- `HOG_THRESHOLD` is referenced in `auth.py` for fallback matching.
- `LBPH_THRESHOLD` exists in `face_engine.py` (legacy / unused in current DeepFace-first flow).

### 3.2 Upload size limits
- Flask rejects oversized payloads via `MAX_CONTENT_LENGTH`.
- API returns HTTP 413 with an error message referencing `MAX_IMAGE_MB`.

## 4. Data Model (MongoDB)

### 4.1 Database collections
- `users`
- `logs`

### 4.2 `users` document fields (`backend/models/user.py`)
Core fields:
- `username` (lowercased)
- `email` (lowercased)
- `password_hash` (bcrypt hash)
- `full_name`
- `face_registered` (bool)
- `face_method` (e.g., `deepface`, `opencv_hog`)
- `face_model` (DeepFace model name; may be `null` for fallback)
- `face_embedding` (list of floats; embedding vector)
- `is_active` (bool)
- `login_count`, `created_at`, `updated_at`, `last_login`

Backward compatibility:
- Legacy fields `face_encoding` and `face_method` may exist.
- `User.all_with_face()` normalizes legacy documents into `face_embedding` and `face_model`.

### 4.3 `logs` document fields (`backend/models/log.py`)
- `user_id` (ObjectId or `None`)
- `username`
- `method` (e.g., `register`, `password`, `face`, `face_login`, etc.)
- `success` (bool)
- `ip`
- `user_agent`
- `note`
- `timestamp`

### 4.4 Indexes (`backend/db.py`)
- `users.email` unique
- `users.username` unique
- `logs` index on `(user_id, timestamp desc)`

## 5. JWT Authentication

### 5.1 Token creation
- `make_tokens(user_id)` in `backend/middleware/auth.py`
  - `access_token`
  - `refresh_token`

### 5.2 Required header format
Protected endpoints expect:
- `Authorization: Bearer <token>`

### 5.3 JWT guard decorator
- `jwt_guard` validates JWT via `verify_jwt_in_request()`.
- Returns:
  - 401 for invalid/absent tokens or missing user
  - 403 for deactivated users
- Injects `current_user` into route handlers.

## 6. API Reference

### 6.1 Base URLs
- Auth: `/api/auth/...`
- Users: `/api/users/...`
- Health: `/api/health`

### 6.2 FaceAuth endpoints (`backend/routes/auth.py`)

#### Public
1. **POST `/api/auth/detect-faces`**
   - Purpose: count faces for pre-registration.
   - Input:
     - `multipart/form-data` with field `image`, or
     - JSON base64 with key `image`.
   - Output:
     - `face_count`
     - `status`: `ok` | `no_face` | `multiple_faces`
     - `ready_for_registration`: true when `face_count == 1`

#### Authenticated (JWT required)
2. **POST `/api/auth/register`**
   - Creates user account.
   - Input (JSON): `username`, `email`, `password`, `full_name`.
   - Output: access token + refresh token + created user.

3. **POST `/api/auth/login`**
   - Password login.
   - Input (JSON): `email_or_username`, `password`.
   - Output: tokens + user.

4. **POST `/api/auth/register-face`**
   - Register face for `current_user`.
   - Input: image via `multipart/form-data` or JSON base64.
   - Embedding:
     - Tries DeepFace first.
     - Falls back to OpenCV/HOG if DeepFace fails.
   - Output: updated user.

5. **POST `/api/auth/login-face`**
   - Face login (NO JWT).
   - Input: image.
   - Output:
     - tokens
     - user
     - `match_confidence` (from `_match_score`)
     - `match_distance` (from `_match_dist`)
     - `face_model`

6. **DELETE `/api/auth/remove-face`**
   - Clears face embedding and flags.

7. **POST `/api/auth/refresh`**
   - Uses refresh token (`jwt_required(refresh=True)`).

8. **GET `/api/auth/me`**
   - Returns `current_user` profile.

9. **POST `/api/auth/logout`**
   - Stateless logout: instructs client to discard tokens.

10. **POST `/api/auth/change-password`**
   - Input (JSON): `old_password`, `new_password`.

11. **GET `/api/auth/face-status`**
   - Returns:
     - `face_registered`
     - `face_method`
     - `username`

### 6.3 User endpoints (`backend/routes/user.py`)
All require JWT.
- `GET /api/users/profile` (current profile)
- `PUT /api/users/profile` (update profile fields)
- `GET /api/users/login-history?limit=20`
- `GET /api/users/stats`
- `GET /api/users/all?skip=0&limit=50` (admin-like view; no explicit admin role enforcement in code)
- `DELETE /api/users/delete` (requires password confirmation)
- `PUT /api/users/deactivate`

## 7. Face Engines (DeepFace + OpenCV/HOG)


### 7.1 DeepFace embedding & matching (`backend/utils/deepface_engine.py`)
**Embedding**
- Decode image bytes using OpenCV.
- Call:
  - `DeepFace.represent(img_path=img, model_name=..., detector_backend=..., enforce_detection=False, align=True)`
- Extract `embedding` from DeepFace output.

**Matching**
- Compute embedding distance using:
  - If metric is `cosine`: `distance = 1 - cosine_similarity`
  - Else: Euclidean norm
- `find_best_match()`:
  - iterates all candidates
  - returns the best candidate with `dist <= DEEPFACE_THRESHOLD`
  - also adds `_match_score` derived from distance

### 7.2 OpenCV/HOG fallback (`backend/utils/face_engine.py`)
**Face detection**
- DNN detector loaded from:
  - `models/face_models/deploy.prototxt`
  - `models/face_models/face_detector.caffemodel`
- Fallback to Haar cascade.

**Encoding**
- Detect a single face ROI
- Crop with padding, grayscale + CLAHE
- Resize to 64×64
- Compute HOG descriptor
- Reduce to 128 dims by mean pooling
- L2 normalize

**Matching**
- Cosine similarity threshold matching is implemented in legacy `find_match()`.
- Note: the current `auth.py` uses `hog_find_match` and `HOG_THRESHOLD` for fallback decisions.

## 8. Face Data Model & Working Process (Deep details)

### 8.1 What is stored in MongoDB
When you call **POST `/api/auth/register-face`** (JWT required), the backend:
- Generates a face embedding vector (currently a 128-d vector for DeepFace-compatible output)
- Stores it into the authenticated user document:
  - `face_embedding`: `list[float]`
  - `face_model`: DeepFace model name (e.g., `Facenet512`) OR `null` if OpenCV/HOG fallback is used
  - `face_method`: identifies which embedding method was used (e.g., `deepface`, `opencv_hog`)
  - `face_registered`: `true`

When you call **DELETE `/api/auth/remove-face`** (JWT required), the backend clears the face fields:
- `face_embedding = None`
- `face_model = None`
- `face_registered = false`
- `face_method = None`

### 8.2 How matching works during **POST `/api/auth/login-face`**
1. The backend generates an embedding for the uploaded image (DeepFace first, then OpenCV/HOG fallback).
2. It loads all users where `face_registered=true`.
3. For each candidate, it computes an embedding distance/score.
4. The best candidate is selected only if it satisfies the configured threshold:
   - DeepFace uses `DEEPFACE_THRESHOLD` (distance upper bound)
   - OpenCV/HOG fallback uses `HOG_THRESHOLD` (cosine-threshold semantics in legacy matching)
5. If a match is found, the backend returns:
   - JWT tokens
   - user object
   - `match_confidence` and `match_distance`

### 8.3 Common reasons face APIs are “not working”
- Wrong request format (image field name must be `image`)
- Image decoding failure (corrupt image)
- Face detector returns 0 or multiple faces (quality/lighting/pose issue)
- DeepFace runtime failure (dependency/model issues)
- Threshold too strict for your camera/lighting

---

## 9. Debugging & Verification


### 8.1 Verify image pipeline
1. Call **POST `/api/auth/detect-faces`** with a real face image.
2. Confirm response `face_count`:
   - `1` is ideal
   - `0` means detection/threshold/image quality issue

### 8.2 Verify protected JWT flow
- Ensure you send header:
  - `Authorization: Bearer <ACCESS_TOKEN>`

### 8.3 Verify full face login
Sequence:
1. Register face: `POST /api/auth/register-face` (JWT required)
2. Face login: `POST /api/auth/login-face` (no JWT)
3. Check returned tokens + match info

## 9. Test Suite
- `test_all_apis.py`
- Usage:
  - Start server: `python app.py`
  - Run tests: `python test_all_apis.py`

Note: Face login tests require a **real face** image. The included tests use a fake placeholder JPEG which is intended to verify endpoint behavior (error handling), not biometric success.

## 10. Postman / REST Client Collections
The repository includes ready-to-run request samples:
- `api_samples.http` (full flow + JWT header usage)
- `face_api_check.http` (focused face endpoint verification)


