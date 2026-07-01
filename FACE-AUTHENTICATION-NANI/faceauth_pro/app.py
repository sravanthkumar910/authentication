"""
app.py  –  Face Authentication System
Run:  python app.py
"""
import os
from datetime import timedelta
from dotenv import load_dotenv

load_dotenv(os.path.join(os.path.dirname(__file__), ".env"))

from flask import Flask, jsonify, send_from_directory
from flask_cors import CORS
from flask_jwt_extended import JWTManager

from backend.db            import connect_db, close_db
from backend.routes.auth   import auth_bp
from backend.routes.user   import user_bp


def create_app() -> Flask:
    app = Flask(
        __name__,
        template_folder="frontend/templates",
        static_folder="frontend/static",
    )

    # ── Config ────────────────────────────────────────────────────
    app.config["SECRET_KEY"]                = os.getenv("SECRET_KEY",     "dev-flask-secret")
    app.config["JWT_SECRET_KEY"]            = os.getenv("JWT_SECRET_KEY", "dev-jwt-secret")
    app.config["JWT_ACCESS_TOKEN_EXPIRES"]  = timedelta(seconds=int(os.getenv("JWT_ACCESS_TOKEN_EXPIRES",  "3600")))
    app.config["JWT_REFRESH_TOKEN_EXPIRES"] = timedelta(seconds=int(os.getenv("JWT_REFRESH_TOKEN_EXPIRES","604800")))
    app.config["MAX_CONTENT_LENGTH"]        = int(float(os.getenv("MAX_IMAGE_MB", "10")) * 1024 * 1024)

    # ── Extensions ────────────────────────────────────────────────
    CORS(app, resources={r"/api/*": {"origins": "*"}})
    JWTManager(app)

    # ── Database ──────────────────────────────────────────────────
    connect_db()

    # ── Blueprints ────────────────────────────────────────────────
    app.register_blueprint(auth_bp)
    app.register_blueprint(user_bp)

    # ── Health ────────────────────────────────────────────────────
    @app.route("/api/health")
    def health():
        from backend.db import get_db
        db_ok = get_db() is not None
        return jsonify({
            "success": True,
            "status":   "ok" if db_ok else "degraded",
            "database": "connected" if db_ok else "disconnected",
            "version":  "1.0.0",
        }), 200 if db_ok else 503

    # ── API index ─────────────────────────────────────────────────
    @app.route("/api")
    def api_index():
        return jsonify({
            "name":    "Face Authentication API",
            "version": "1.0.0",
            "endpoints": {
                "auth": [
                    "POST /api/auth/register",
                    "POST /api/auth/login",
                    "POST /api/auth/login-face",
                    "POST /api/auth/register-face  [JWT]",
                    "DELETE /api/auth/remove-face  [JWT]",
                    "POST /api/auth/refresh        [Refresh JWT]",
                    "GET  /api/auth/me             [JWT]",
                    "POST /api/auth/logout         [JWT]",
                    "POST /api/auth/change-password[JWT]",
                    "GET  /api/auth/face-status    [JWT]",
                    "POST /api/auth/detect-faces",
                ],
                "users": [
                    "GET    /api/users/profile       [JWT]",
                    "PUT    /api/users/profile       [JWT]",
                    "GET    /api/users/login-history [JWT]",
                    "GET    /api/users/stats         [JWT]",
                    "GET    /api/users/all           [JWT]",
                    "DELETE /api/users/delete        [JWT]",
                    "PUT    /api/users/deactivate    [JWT]",
                ],
                "system": [
                    "GET /api/health",
                    "GET /api",
                ]
            }
        })

    # ── Serve frontend ────────────────────────────────────────────
    @app.route("/", defaults={"path": ""})
    @app.route("/<path:path>")
    def serve(path):
        if path and os.path.exists(os.path.join(app.static_folder, path)):
            return send_from_directory(app.static_folder, path)
        return send_from_directory(app.template_folder, "index.html")

    # ── Error handlers ────────────────────────────────────────────
    @app.errorhandler(404)
    def not_found(e):
        return jsonify({"success": False, "error": "Not found"}), 404

    @app.errorhandler(413)
    def too_large(e):
        return jsonify({"success": False,
                        "error": f"Image too large. Max {os.getenv('MAX_IMAGE_MB','10')}MB"}), 413

    @app.errorhandler(500)
    def server_error(e):
        return jsonify({"success": False, "error": "Internal server error"}), 500

    return app


if __name__ == "__main__":
    application = create_app()
    port  = int(os.getenv("PORT", "5000"))
    debug = os.getenv("FLASK_DEBUG", "true").lower() == "true"
    print("\n" + "═"*55)
    print("  🔐  Face Authentication System  v1.0")
    print(f"  🌐  http://localhost:{port}")
    print(f"  📋  API Docs: http://localhost:{port}/api")
    print("═"*55 + "\n")
    application.run(host="0.0.0.0", port=port, debug=debug)
