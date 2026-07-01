"""
backend/routes/auth.py  –  All Authentication APIs

POST  /api/auth/register          Create account
POST  /api/auth/login             Password login → JWT
POST  /api/auth/login-face        Face login     → JWT
POST  /api/auth/register-face     Register face  [JWT]
DELETE /api/auth/remove-face      Remove face    [JWT]
POST  /api/auth/refresh           Refresh token  [Refresh JWT]
GET   /api/auth/me                My profile     [JWT]
POST  /api/auth/logout            Logout         [JWT]
POST  /api/auth/change-password   Change pw      [JWT]
GET   /api/auth/face-status       Face info      [JWT]
POST  /api/auth/detect-faces      Count faces (no auth)
"""
import base64
import os
from flask import Blueprint, jsonify, request, send_file

from flask_jwt_extended import get_jwt_identity, jwt_required
from pymongo.errors import DuplicateKeyError
import io

from backend.middleware.auth import jwt_guard, make_tokens, client_ip
from backend.models.user     import User
from backend.models.log      import Log
from backend.utils.face_engine import face_count, encode_face as hog_encode_face, find_match as hog_find_match

from backend.utils.deepface_engine import represent as deepface_represent
from backend.utils.deepface_engine import find_best_match as deepface_find_best_match




auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")


# ── Helpers ──────────────────────────────────────────────────────

def ok(data: dict = None, msg: str = "", code: int = 200, **kwargs):
    # Backward/forward compatibility: some routes may pass `message=`.
    if "message" in kwargs and not msg:
        msg = kwargs["message"]
    body = {"success": True, "message": msg}
    if data:
        body.update(data)
    return jsonify(body), code


def fail(msg: str, code: int = 400):
    return jsonify({"success": False, "error": msg}), code


def get_image() -> bytes | None:
    """Accept image as multipart file OR JSON base64.

    Backend is tolerant to common field-name variations:
      - multipart: image/file/photo/face (first non-empty wins)
      - json:      image/photo/file/face (base64 string)
    """

    # 1) multipart/form-data
    if request.files:
        for key in ("image", "file", "photo", "face"):
            if key in request.files:
                data = request.files[key].read()
                return data if data else None
        # fallback: take first uploaded file field
        try:
            for _, f in request.files.items():
                data = f.read()
                return data if data else None
        except Exception:
            pass

    # 2) JSON base64
    j = request.get_json(silent=True) or {}
    if isinstance(j, dict):
        for key in ("image", "photo", "file", "face"):
            b64 = j.get(key, "")
            if not b64:
                continue
            if "," in b64:
                b64 = b64.split(",", 1)[1]
            try:
                return base64.b64decode(b64)
            except Exception:
                return None

    return None



# ── 1. REGISTER ──────────────────────────────────────────────────
@auth_bp.route("/register", methods=["POST"])
def register():
    """
    Create a new user account.

    Body (JSON):
      username    string  required  min 3 chars
      email       string  required  valid email
      password    string  required  min 6 chars
      full_name   string  optional
    """
    d = request.get_json(force=True, silent=True) or {}

    username  = (d.get("username")  or "").strip()
    email     = (d.get("email")     or "").strip()
    password  = (d.get("password")  or "")
    full_name =  d.get("full_name", "")

    # Validate
    if len(username) < 3:
        return fail("username must be at least 3 characters")
    if not email or "@" not in email:
        return fail("Valid email address is required")
    if len(password) < 6:
        return fail("Password must be at least 6 characters")

    try:
        user   = User.create(username, email, password, full_name)
        tokens = make_tokens(str(user["_id"]))
        Log.record(username, "register", True,
                   user_id=str(user["_id"]), ip=client_ip())
        return ok({**tokens, "user": User.to_dict(user)},
                  "Registration successful! 🎉", code=201)
    except DuplicateKeyError as e:
        field = "email" if "email" in str(e) else "username"
        return fail(f"This {field} is already registered", 409)
    except Exception as e:
        return fail(f"Registration failed: {e}", 500)


# ── 2. PASSWORD LOGIN ─────────────────────────────────────────────
@auth_bp.route("/login", methods=["POST"])
def login():
    """
    Login with email/username + password.

    Body (JSON):
      email_or_username  string  required
      password           string  required
    """
    d     = request.get_json(force=True, silent=True) or {}
    ident = (d.get("email_or_username") or "").strip()
    pw    = (d.get("password") or "")
    ip    = client_ip()
    ua    = request.user_agent.string

    if not ident or not pw:
        return fail("email_or_username and password are required")

    user = User.by_email_or_username(ident)

    if not user or not User.verify_password(user, pw):
        Log.record(ident, "password", False, ip=ip, ua=ua,
                   note="Invalid credentials")
        return fail("Invalid credentials. Check email/username and password.", 401)

    if not user.get("is_active", True):
        return fail("Account is deactivated. Contact support.", 403)

    uid    = str(user["_id"])
    tokens = make_tokens(uid)
    User.record_login(uid)
    Log.record(user["username"], "password", True, user_id=uid, ip=ip, ua=ua)

    return ok({**tokens, "user": User.to_dict(user)}, "Login successful ✅")


# ── 3. REGISTER FACE  [JWT] ───────────────────────────────────────
@auth_bp.route("/register-face", methods=["POST"])
@jwt_guard
def register_face(current_user):
    """
    Register face for the authenticated user.

    Body: multipart form-data  → field: image (file)
       OR JSON                 → field: image (base64 string)

    The face is encoded as a 128-d HOG descriptor and stored in MongoDB.
    No raw image is ever stored.
    """
    img_bytes = get_image()
    if not img_bytes:
        # More diagnostics for front-end compatibility issues
        multipart_keys = list(request.files.keys()) if request.files else []
        json_body = request.get_json(silent=True) or {}
        json_keys  = list(json_body.keys()) if isinstance(json_body, dict) else []
        return fail(
            "No image bytes received. "
            f"multipart_keys={multipart_keys} json_keys={json_keys}. "
            "Send image as multipart field (commonly 'image') or JSON base64 under key 'image'."
        )


    # Prefer DeepFace, but fall back to OpenCV/HOG if DeepFace is unavailable.
    emb, err = deepface_represent(img_bytes)

    method = "deepface"
    model_name = os.getenv("DEEPFACE_MODEL", "Facenet512")

    if err or not emb:
        emb, hog_err = hog_encode_face(img_bytes)
        method = "opencv_hog"
        model_name = None
        if hog_err or not emb:
            # Preserve original DeepFace error if we couldn't fall back.
            return fail(err or hog_err or "Failed to create face embedding")

    uid = str(current_user["_id"])
    saved = User.save_face(
        uid,
        emb,
        method=method,
        model=model_name,
    )

    if not saved:
        return fail("Failed to save face embedding. Try again.", 500)

    # Re-read user to ensure response reflects the updated face fields.
    refreshed = User.by_id(uid)
    if not refreshed:
        return fail("Face saved but user could not be reloaded.", 500)

    Log.record(
        current_user["username"],
        "face_register",
        True,
        user_id=uid,
        ip=client_ip(),
        note=f"Face registered via DeepFace ({os.getenv('DEEPFACE_MODEL','Facenet512')})",
    )

    return ok(
        {"user": User.to_dict(refreshed)},
        "Face registered successfully! You can now use Face Login. ✅",
    )




# ── 4. FACE LOGIN ────────────────────────────────────────────────
@auth_bp.route("/login-face", methods=["POST"])
def login_face():

    """
    Authenticate using face recognition.

    Body: multipart form-data  → field: image (file)
       OR JSON                 → field: image (base64 string)

    Process:
      1. Detect face in image (DNN → Haar fallback)
      2. Extract 128-d HOG encoding
      3. Compare against all registered faces in MongoDB
      4. Return JWT if match found
    """
    ip = client_ip()
    ua = request.user_agent.string

    img_bytes = get_image()
    if not img_bytes:
        multipart_keys = list(request.files.keys()) if request.files else []
        json_body = request.get_json(silent=True) or {}
        json_keys  = list(json_body.keys()) if isinstance(json_body, dict) else []
        return fail(
            "No image bytes received in login-face. "
            f"multipart_keys={multipart_keys} json_keys={json_keys}."
        )

    # Step 1: Prefer DeepFace embedding, but fall back to OpenCV/HOG.
    unknown_emb, err = deepface_represent(img_bytes)

    method = "deepface"
    model_name = os.getenv("DEEPFACE_MODEL", "Facenet512")

    if err or not unknown_emb:
        method = "opencv_hog"
        model_name = None
        unknown_emb, hog_err = hog_encode_face(img_bytes)
        if hog_err or not unknown_emb:
            Log.record("unknown", "face", False, ip=ip, note=err or hog_err)
            return fail(err or hog_err or "Failed to create face embedding")


    # Step 2: Load all registered faces from MongoDB
    candidates = User.all_with_face()
    if not candidates:
        return fail("No registered faces found. Please register your face first.", 404)

    # Step 3: Find best match
    if method == "deepface":
        matched = deepface_find_best_match(
            unknown_emb,
            candidates,
            threshold=float(os.getenv("DEEPFACE_THRESHOLD", "0.4")),
        )
    else:
        # OpenCV/HOG matching: use face_encoding + cosine threshold.
        matched = hog_find_match(
            unknown_emb,
            candidates,
            threshold=float(os.getenv("HOG_THRESHOLD", "0.85")),
        )


    if not matched:
        Log.record("unknown", "face", False, ip=ip, ua=ua,
                   note="No matching face found in database")
        return fail("Face not recognised. "
                    "Please register your face or try again with better lighting.", 401)


    # Step 4: Load full user and issue tokens
    uid  = str(matched["_id"])
    user = User.by_id(uid)

    if not user or not user.get("is_active", True):
        return fail("Account not found or deactivated.", 403)

    tokens = make_tokens(uid)
    User.record_login(uid)
    note_prefix = "DeepFace" if method == "deepface" else "OpenCV/HOG"
    Log.record(
        user["username"],
        "face",
        True,
        user_id=uid,
        ip=ip,
        ua=ua,
        note=f"{note_prefix} match: score={matched.get('_match_score', 0):.3f} dist={matched.get('_match_dist', 0):.4f} model={matched.get('face_model') or os.getenv('DEEPFACE_MODEL','Facenet512')}" ,
    )



    return ok(
        {
            **tokens,
            "user": User.to_dict(user),
            "match_confidence": matched.get("_match_score", 0),
            "match_distance": matched.get("_match_dist"),
            "face_model": matched.get("face_model"),
        },
        f"Welcome back, {user['username']}! 👋"
    )



# ── 5. REMOVE FACE  [JWT] ─────────────────────────────────────────
@auth_bp.route("/remove-face", methods=["DELETE"])
@jwt_guard
def remove_face(current_user):
    """Remove face data for the authenticated user."""
    uid = str(current_user["_id"])
    User.remove_face(uid)

    Log.record(current_user["username"], "face_remove", True,
               user_id=uid, ip=client_ip())
    return ok(message="Face data removed successfully.")


# ── 6. REFRESH TOKEN ─────────────────────────────────────────────
@auth_bp.route("/refresh", methods=["POST"])
@jwt_required(refresh=True)
def refresh():
    """Refresh expired access token using refresh token."""
    uid    = get_jwt_identity()
    tokens = make_tokens(uid)
    return ok(tokens, "Token refreshed")


# ── 7. ME  [JWT] ─────────────────────────────────────────────────
@auth_bp.route("/me", methods=["GET"])
@jwt_guard
def me(current_user):
    """Get authenticated user's profile."""
    return ok({"user": User.to_dict(current_user)}, "Profile fetched")


# ── 8. LOGOUT  [JWT] ─────────────────────────────────────────────
@auth_bp.route("/logout", methods=["POST"])
@jwt_guard
def logout(current_user):
    """
    Logout (JWT is stateless – advise client to discard token).
    In production, maintain a token blacklist in Redis.
    """
    Log.record(current_user["username"], "logout", True,
               user_id=str(current_user["_id"]), ip=client_ip())
    return ok(message="Logged out. Discard your token on the client.")


# ── 9. CHANGE PASSWORD  [JWT] ────────────────────────────────────
@auth_bp.route("/change-password", methods=["POST"])
@jwt_guard
def change_password(current_user):
    """
    Change password.

    Body (JSON):
      old_password  string  required
      new_password  string  required (min 6 chars)
    """
    d    = request.get_json(force=True, silent=True) or {}
    old  = d.get("old_password", "")
    new  = d.get("new_password", "")

    if not old or not new:
        return fail("old_password and new_password are required")
    if len(new) < 6:
        return fail("New password must be at least 6 characters")
    if not User.verify_password(current_user, old):
        return fail("Current password is incorrect", 401)

    User.change_password(str(current_user["_id"]), new)
    Log.record(current_user["username"], "change_password", True,
               user_id=str(current_user["_id"]), ip=client_ip())
    return ok(message="Password updated successfully ✅")


# ── 10. FACE STATUS  [JWT] ───────────────────────────────────────
@auth_bp.route("/face-status", methods=["GET"])
@jwt_guard
def face_status(current_user):
    """Get face registration status for current user."""
    return ok({
        "face_registered": current_user.get("face_registered", False),
        "face_method":     current_user.get("face_method"),
        "username":        current_user["username"],
    }, "Face status retrieved")


# ── 11. DETECT FACES (public utility) ────────────────────────────
@auth_bp.route("/detect-faces", methods=["POST"])
def detect_faces_api():
    """
    Count faces in an image (no auth required).
    Useful for front-end validation before registration.

    Body: multipart form-data  → field: image
       OR JSON                 → field: image (base64)
    """
    img_bytes = get_image()
    if not img_bytes:
        return fail("No image provided.")

    count = face_count(img_bytes)
    status = "ok" if count == 1 else ("no_face" if count == 0 else "multiple_faces")

    return ok({
        "face_count": count,
        "status":     status,
        "ready_for_registration": count == 1,
    }, f"{count} face(s) detected")
