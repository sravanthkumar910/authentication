"""
backend/models/user.py  –  User model with full MongoDB operations
"""
from datetime import datetime, timezone
from bson import ObjectId
import bcrypt
from backend.db import get_db


# DeepFace embeddings are stored as numeric lists.
# For backward compatibility we still read legacy `face_encoding` if present.


def _now():
    return datetime.now(timezone.utc)


def _hash(plain: str) -> str:
    return bcrypt.hashpw(plain.encode(), bcrypt.gensalt(12)).decode()


def _verify(plain: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(plain.encode(), hashed.encode())
    except Exception:
        return False


class User:
    # ────────────── CREATE ──────────────────────────────────────
    @staticmethod
    def create(username: str, email: str, password: str, full_name: str = ""):
        db  = get_db()
        doc = {
            "username":        username.strip().lower(),
            "email":           email.strip().lower(),
            "password_hash":   _hash(password),
            "full_name":       full_name.strip(),
            # Backward compat:
            # - older versions used `face_encoding` (128-d custom HOG)
            # - DeepFace integration uses `face_embedding` + `face_model`
            "face_embedding":  None,
            "face_model":      None,   # e.g. "Facenet512"
            "face_registered": False,
            "face_method":     None,   # "deepface" (or older method names)

            "is_active":       True,
            "login_count":     0,
            "created_at":      _now(),
            "updated_at":      _now(),
            "last_login":      None,
        }
        result  = db.users.insert_one(doc)
        doc["_id"] = result.inserted_id
        return doc

    # ────────────── READ ────────────────────────────────────────
    @staticmethod
    def by_id(uid):
        try:
            return get_db().users.find_one({"_id": ObjectId(uid)})
        except Exception:
            return None

    @staticmethod
    def by_email(email: str):
        return get_db().users.find_one({"email": email.strip().lower()})

    @staticmethod
    def by_username(username: str):
        return get_db().users.find_one({"username": username.strip().lower()})

    @staticmethod
    def by_email_or_username(ident: str):
        ident = ident.strip().lower()
        return get_db().users.find_one(
            {"$or": [{"email": ident}, {"username": ident}]}
        )

    @staticmethod
    def all_users(skip=0, limit=50):
        cur = get_db().users.find(
            {}, {"password_hash": 0, "face_encoding": 0}
        )
        return list(cur.skip(skip).limit(limit))

    @staticmethod
    def all_with_face():
        """All users who have a registered face (for matching loop)."""
        cur = get_db().users.find(
            # Prefer new field `face_embedding`. If older docs exist, fall back to `face_encoding`.
            {
                "face_registered": True,
                "$or": [
                    {"face_embedding": {"$ne": None}},
                    {"face_encoding": {"$ne": None}},
                ],
            },
            {"_id": 1, "username": 1, "email": 1, "full_name": 1, "face_embedding": 1, "face_model": 1, "face_encoding": 1}
        )
        out = []
        for u in list(cur):
            if u.get("face_embedding") is not None:
                out.append(u)
            else:
                # normalize legacy -> new field
                u["face_embedding"] = u.get("face_encoding")
                u["face_model"] = u.get("face_method")
                out.append(u)
        return out


    # ────────────── UPDATE ──────────────────────────────────────
    @staticmethod
    def update_profile(uid: str, data: dict):
        allowed = {}
        if "full_name" in data:
            allowed["full_name"] = str(data["full_name"]).strip()
        allowed["updated_at"] = _now()
        get_db().users.update_one({"_id": ObjectId(uid)}, {"$set": allowed})
        return User.by_id(uid)

    @staticmethod
    def change_password(uid: str, new_pw: str):
        get_db().users.update_one(
            {"_id": ObjectId(uid)},
            {"$set": {"password_hash": _hash(new_pw), "updated_at": _now()}}
        )

    @staticmethod
    def save_face(
        uid: str,
        embedding: list,
        method: str = "deepface",
        model: str | None = None,
    ) -> bool:
        result = get_db().users.update_one(
            {"_id": ObjectId(uid)},
            {"$set": {
                "face_embedding":   embedding,
                "face_model":       model,
                "face_registered": True,
                "face_method":     method,
                "updated_at":      _now(),
            }}
        )
        return result.modified_count > 0


    @staticmethod
    def remove_face(uid: str):
        get_db().users.update_one(
            {"_id": ObjectId(uid)},
            {"$set": {
            "face_embedding": None,
            "face_model": None,
            "face_registered": False,
            "face_method":     None,

                "updated_at":      _now(),
            }}
        )

    @staticmethod
    def record_login(uid: str):
        get_db().users.update_one(
            {"_id": ObjectId(uid)},
            {"$set": {"last_login": _now()}, "$inc": {"login_count": 1}}
        )

    @staticmethod
    def set_active(uid: str, active: bool):
        get_db().users.update_one(
            {"_id": ObjectId(uid)},
            {"$set": {"is_active": active, "updated_at": _now()}}
        )

    # ────────────── DELETE ──────────────────────────────────────
    @staticmethod
    def delete(uid: str) -> bool:
        result = get_db().users.delete_one({"_id": ObjectId(uid)})
        return result.deleted_count > 0

    # ────────────── AUTH ────────────────────────────────────────
    @staticmethod
    def verify_password(user: dict, plain: str) -> bool:
        return _verify(plain, user.get("password_hash", ""))

    # ────────────── SERIALISE ───────────────────────────────────
    @staticmethod
    def to_dict(user: dict, include_encoding: bool = False) -> dict | None:
        if not user:
            return None
        out = {
            "id":              str(user["_id"]),
            "username":        user["username"],
            "email":           user["email"],
            "full_name":       user.get("full_name", ""),
            "face_registered": user.get("face_registered", False),
            "face_method":     user.get("face_method"),
            "face_model":      user.get("face_model"),
            "is_active":       user.get("is_active", True),
            "login_count":     user.get("login_count", 0),
            "created_at":      user["created_at"].isoformat() if user.get("created_at") else None,
            "last_login":      user["last_login"].isoformat()  if user.get("last_login")  else None,
        }
        if include_encoding:
            # Do not expose embeddings by default; keep legacy key for compatibility.
            out["face_encoding"] = user.get("face_encoding")
            out["face_embedding"] = user.get("face_embedding")
        return out

