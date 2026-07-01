"""
backend/middleware/auth.py  –  JWT guard decorator
"""
from functools import wraps
from flask import jsonify, request
from flask_jwt_extended import (
    create_access_token, create_refresh_token,
    get_jwt_identity, verify_jwt_in_request,
)
from backend.models.user import User


def make_tokens(user_id: str) -> dict:
    return {
        "access_token":  create_access_token(identity=user_id),
        "refresh_token": create_refresh_token(identity=user_id),
        "token_type":    "Bearer",
    }


def jwt_guard(f):
    """Inject current_user; return 401/403 on auth failure."""
    @wraps(f)
    def wrapper(*args, **kwargs):
        try:
            verify_jwt_in_request()
        except Exception as e:
            return jsonify({"success": False, "error": f"Unauthorized: {e}"}), 401

        uid  = get_jwt_identity()
        user = User.by_id(uid)
        if not user:
            return jsonify({"success": False, "error": "User not found"}), 401
        if not user.get("is_active", True):
            return jsonify({"success": False, "error": "Account deactivated"}), 403
        return f(*args, current_user=user, **kwargs)
    return wrapper


def client_ip() -> str:
    fwd = request.headers.get("X-Forwarded-For")
    return fwd.split(",")[0].strip() if fwd else (request.remote_addr or "unknown")
