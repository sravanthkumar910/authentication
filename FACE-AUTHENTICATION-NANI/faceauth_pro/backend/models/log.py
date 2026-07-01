"""
backend/models/log.py  –  Auth event audit log
"""
from datetime import datetime, timezone
from bson import ObjectId
from backend.db import get_db


def _now():
    return datetime.now(timezone.utc)


class Log:
    @staticmethod
    def record(username: str, method: str, success: bool,
               user_id: str = None, ip: str = "unknown",
               ua: str = "", note: str = ""):
        db = get_db()
        if db is None:
            return
        db.logs.insert_one({
            "user_id":    ObjectId(user_id) if user_id else None,
            "username":   username,
            "method":     method,
            "success":    success,
            "ip":         ip,
            "user_agent": ua,
            "note":       note,
            "timestamp":  _now(),
        })

    @staticmethod
    def for_user(user_id: str, limit: int = 20) -> list:
        db = get_db()
        cursor = db.logs.find(
            {"user_id": ObjectId(user_id)},
            sort=[("timestamp", -1)]
        ).limit(limit)
        return [_fmt(d) for d in cursor]

    @staticmethod
    def all_recent(limit: int = 100) -> list:
        db = get_db()
        return [_fmt(d) for d in
                db.logs.find(sort=[("timestamp", -1)]).limit(limit)]

    @staticmethod
    def stats(user_id: str) -> dict:
        db = get_db()
        total    = db.logs.count_documents({"user_id": ObjectId(user_id)})
        success  = db.logs.count_documents({"user_id": ObjectId(user_id), "success": True})
        by_face  = db.logs.count_documents({"user_id": ObjectId(user_id), "method": "face", "success": True})
        by_pw    = db.logs.count_documents({"user_id": ObjectId(user_id), "method": "password", "success": True})
        return {
            "total": total,
            "successful": success,
            "failed": total - success,
            "face_logins": by_face,
            "password_logins": by_pw,
        }


def _fmt(doc: dict) -> dict:
    doc["_id"]       = str(doc["_id"])
    doc["user_id"]   = str(doc["user_id"]) if doc.get("user_id") else None
    doc["timestamp"] = doc["timestamp"].isoformat()
    return doc
