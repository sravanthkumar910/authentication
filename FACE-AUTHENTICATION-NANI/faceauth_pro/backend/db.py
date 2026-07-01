"""
backend/db.py  –  MongoDB singleton connection
"""
import os
from pymongo import MongoClient
from pymongo.errors import ConnectionFailure, ServerSelectionTimeoutError

_client = None
_db     = None


def connect_db() -> bool:
    global _client, _db
    uri     = os.getenv("MONGO_URI",    "mongodb://localhost:27017/")
    db_name = os.getenv("MONGO_DB_NAME","faceauth_db")
    try:
        _client = MongoClient(uri, serverSelectionTimeoutMS=5000)
        _client.admin.command("ping")
        _db = _client[db_name]

        # Indexes
        _db.users.create_index("email",    unique=True)
        _db.users.create_index("username", unique=True)
        _db.logs.create_index([("user_id", 1), ("timestamp", -1)])

        print(f"[MongoDB] ✅ Connected  ➜  {uri}{db_name}")
        return True
    except (ConnectionFailure, ServerSelectionTimeoutError) as e:
        print(f"[MongoDB] ❌  Cannot connect: {e}")
        print("[MongoDB]    Start MongoDB:  mongod --dbpath /data/db")
        return False


def get_db():
    return _db


def close_db():
    global _client, _db
    if _client:
        _client.close()
        _client = _db = None
