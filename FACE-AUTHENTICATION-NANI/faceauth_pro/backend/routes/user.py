"""
backend/routes/user.py  –  User profile & admin APIs

GET    /api/users/profile          My profile          [JWT]
PUT    /api/users/profile          Update profile      [JWT]
GET    /api/users/login-history    Login audit log     [JWT]
GET    /api/users/stats            Login stats         [JWT]
GET    /api/users/all              All users (admin)   [JWT]
DELETE /api/users/delete           Delete account      [JWT]
PUT    /api/users/deactivate       Deactivate account  [JWT]
"""
from flask import Blueprint, jsonify, request
from backend.middleware.auth import jwt_guard, client_ip
from backend.models.user     import User
from backend.models.log      import Log

user_bp = Blueprint("user", __name__, url_prefix="/api/users")


def ok(data=None, msg="", code=200):
    body = {"success": True, "message": msg}
    if data:
        body.update(data)
    return jsonify(body), code


def fail(msg, code=400):
    return jsonify({"success": False, "error": msg}), code


# ── GET profile ───────────────────────────────────────────────────
@user_bp.route("/profile", methods=["GET"])
@jwt_guard
def get_profile(current_user):
    return ok({"user": User.to_dict(current_user)}, "Profile fetched")


# ── UPDATE profile ────────────────────────────────────────────────
@user_bp.route("/profile", methods=["PUT"])
@jwt_guard
def update_profile(current_user):
    d = request.get_json(force=True, silent=True) or {}
    if not d:
        return fail("No data provided")
    uid     = str(current_user["_id"])
    updated = User.update_profile(uid, d)
    return ok({"user": User.to_dict(updated)}, "Profile updated ✅")


# ── Login history ─────────────────────────────────────────────────
@user_bp.route("/login-history", methods=["GET"])
@jwt_guard
def login_history(current_user):
    limit = min(int(request.args.get("limit", 20)), 100)
    logs  = Log.for_user(str(current_user["_id"]), limit=limit)
    return ok({"logs": logs, "count": len(logs)}, "Login history fetched")


# ── Login stats ───────────────────────────────────────────────────
@user_bp.route("/stats", methods=["GET"])
@jwt_guard
def stats(current_user):
    s = Log.stats(str(current_user["_id"]))
    return ok({"stats": s, "user": User.to_dict(current_user)}, "Stats fetched")


# ── All users (admin view) ────────────────────────────────────────
@user_bp.route("/all", methods=["GET"])
@jwt_guard
def all_users(current_user):
    skip  = int(request.args.get("skip",  0))
    limit = int(request.args.get("limit", 50))
    users = User.all_users(skip=skip, limit=limit)
    return ok({
        "users": [User.to_dict(u) for u in users],
        "count": len(users),
    }, "Users fetched")


# ── Delete account ────────────────────────────────────────────────
@user_bp.route("/delete", methods=["DELETE"])
@jwt_guard
def delete_account(current_user):
    d  = request.get_json(force=True, silent=True) or {}
    pw = d.get("password", "")
    if not pw:
        return fail("Password is required to delete your account")
    if not User.verify_password(current_user, pw):
        return fail("Incorrect password", 401)
    uid = str(current_user["_id"])
    User.delete(uid)
    Log.record(current_user["username"], "delete_account", True,
               ip=client_ip(), note="Account permanently deleted")
    return ok(message="Account deleted permanently.")


# ── Deactivate ────────────────────────────────────────────────────
@user_bp.route("/deactivate", methods=["PUT"])
@jwt_guard
def deactivate(current_user):
    User.set_active(str(current_user["_id"]), False)
    return ok(message="Account deactivated.")
