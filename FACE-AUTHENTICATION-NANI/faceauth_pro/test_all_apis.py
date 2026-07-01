"""
test_all_apis.py – Complete API test suite
Run the server first: python app.py
Then: python test_all_apis.py
"""
import sys, json, time, base64
import requests

BASE  = "http://localhost:5000"
TOKEN = None
USER  = None
TS    = str(int(time.time()))  # unique suffix to avoid duplicate users

# ── helpers ──────────────────────────────────────────────────────
GREEN = "\033[92m"; RED = "\033[91m"; YELLOW = "\033[93m"
CYAN  = "\033[96m"; RESET = "\033[0m"; BOLD = "\033[1m"

passed = failed = 0

def step(title):
    print(f"\n{CYAN}{BOLD}{'─'*52}{RESET}")
    print(f"{CYAN}{BOLD}  {title}{RESET}")
    print(f"{CYAN}{'─'*52}{RESET}")

def check(label, res, expect_ok=True, expect_code=None):
    global passed, failed, TOKEN, USER
    ok    = res.ok if expect_ok else not res.ok
    code  = res.status_code
    code_ok = (code == expect_code) if expect_code else True
    overall = ok and code_ok

    sym = f"{GREEN}✅{RESET}" if overall else f"{RED}❌{RESET}"
    print(f"  {sym}  [{code}]  {label}")

    try:
        body = res.json()
        if not overall:
            print(f"       {RED}→ {body}{RESET}")
        elif body.get("access_token"):
            TOKEN = body["access_token"]
            USER  = body.get("user")
    except Exception:
        pass

    if overall: passed += 1
    else:       failed += 1
    return res

def auth_headers():
    return {"Authorization": f"Bearer {TOKEN}"} if TOKEN else {}

# ── dummy 1×1 white JPEG as fake face image ──────────────────────
def fake_face_jpg():
    # 1×1 white JPEG (valid image, no real face – tests endpoint accepts image)
    return base64.b64decode(
        "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8U"
        "HRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgN"
        "DRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIy"
        "MjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFgABAQEAAAAAAAAAAAAAAAAABgUEB"
        "/8QAHhAAAQQDAQEBAAAAAAAAAAAAAQIDBAUREiEx/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP"
        "/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AKNkmqpa5VTkr5BQAAAASUVORK5CYII="
    )

# ════════════════════════════════════════════════════════════════
step("1 · System")
check("GET /api/health",          requests.get(f"{BASE}/api/health"))
check("GET /api  (index)",        requests.get(f"{BASE}/api"))

# ════════════════════════════════════════════════════════════════
step("2 · Registration")
payload = {"username": f"testuser{TS}", "email": f"test{TS}@example.com",
           "password": "testpass123", "full_name": "Test User"}
check("POST /api/auth/register", requests.post(f"{BASE}/api/auth/register", json=payload), expect_code=201)
check("POST /api/auth/register (duplicate)",
      requests.post(f"{BASE}/api/auth/register", json=payload), expect_ok=False, expect_code=409)
check("POST /api/auth/register (short pw)",
      requests.post(f"{BASE}/api/auth/register",
                    json={"username":"x","email":"x@x.com","password":"ab"}),
      expect_ok=False, expect_code=400)
check("POST /api/auth/register (bad email)",
      requests.post(f"{BASE}/api/auth/register",
                    json={"username":"y","email":"notanemail","password":"pass123"}),
      expect_ok=False, expect_code=400)

# ════════════════════════════════════════════════════════════════
step("3 · Password Login")
check("POST /api/auth/login (by email)",
      requests.post(f"{BASE}/api/auth/login",
                    json={"email_or_username": f"test{TS}@example.com", "password": "testpass123"}))
check("POST /api/auth/login (by username)",
      requests.post(f"{BASE}/api/auth/login",
                    json={"email_or_username": f"testuser{TS}", "password": "testpass123"}))
check("POST /api/auth/login (wrong password)",
      requests.post(f"{BASE}/api/auth/login",
                    json={"email_or_username": f"test{TS}@example.com", "password": "wrongpw"}),
      expect_ok=False, expect_code=401)
check("POST /api/auth/login (missing fields)",
      requests.post(f"{BASE}/api/auth/login", json={}),
      expect_ok=False, expect_code=400)

# ════════════════════════════════════════════════════════════════
step("4 · Protected Auth Routes  [JWT required]")
H = auth_headers()
check("GET  /api/auth/me",          requests.get(f"{BASE}/api/auth/me", headers=H))
check("GET  /api/auth/face-status", requests.get(f"{BASE}/api/auth/face-status", headers=H))
check("GET  /api/auth/me (no token)",
      requests.get(f"{BASE}/api/auth/me"), expect_ok=False, expect_code=401)

# ════════════════════════════════════════════════════════════════
step("5 · Face Detection API (public)")
# with fake image (no real face – should return face_count=0)
fd = {"image": base64.b64encode(fake_face_jpg()).decode()}
r  = requests.post(f"{BASE}/api/auth/detect-faces", json=fd)
check("POST /api/auth/detect-faces (base64)", r)
if r.ok:
    fc = r.json().get("face_count", -1)
    print(f"       → face_count={fc} (0 expected – test image has no real face)")

check("POST /api/auth/detect-faces (no image)",
      requests.post(f"{BASE}/api/auth/detect-faces", json={}),
      expect_ok=False, expect_code=400)

# ════════════════════════════════════════════════════════════════
step("6 · Face Registration  [JWT required]")
# with fake image (no real face – should fail gracefully)
files = {"image": ("face.jpg", fake_face_jpg(), "image/jpeg")}
r = requests.post(f"{BASE}/api/auth/register-face",
                  headers=H, files=files)
# Will fail because no real face in test image – that's correct behavior
print(f"  ℹ️   [{r.status_code}]  POST /api/auth/register-face "
      f"(fake image → {'no face error' if not r.ok else 'OK'})")
if not r.ok:
    print(f"       → {r.json().get('error','')}")

check("POST /api/auth/register-face (no image)",
      requests.post(f"{BASE}/api/auth/register-face", headers=H, json={}),
      expect_ok=False, expect_code=400)
check("POST /api/auth/register-face (no auth)",
      requests.post(f"{BASE}/api/auth/register-face", files=files),
      expect_ok=False, expect_code=401)

# ════════════════════════════════════════════════════════════════
step("7 · Face Login  (no registered faces yet)")
r = requests.post(f"{BASE}/api/auth/login-face",
                  files={"image": ("face.jpg", fake_face_jpg(), "image/jpeg")})
print(f"  ℹ️   [{r.status_code}]  POST /api/auth/login-face "
      f"(no registered faces → expected 400/401/404)")
check("POST /api/auth/login-face (no image)",
      requests.post(f"{BASE}/api/auth/login-face", json={}),
      expect_ok=False)

# ════════════════════════════════════════════════════════════════
step("8 · User Profile Routes  [JWT required]")
check("GET /api/users/profile",
      requests.get(f"{BASE}/api/users/profile", headers=H))
check("PUT /api/users/profile",
      requests.put(f"{BASE}/api/users/profile",
                   headers=H, json={"full_name": "Updated Name"}))
check("GET /api/users/login-history",
      requests.get(f"{BASE}/api/users/login-history", headers=H))
check("GET /api/users/stats",
      requests.get(f"{BASE}/api/users/stats", headers=H))
check("GET /api/users/all",
      requests.get(f"{BASE}/api/users/all", headers=H))

# ════════════════════════════════════════════════════════════════
step("9 · Change Password")
check("POST /api/auth/change-password",
      requests.post(f"{BASE}/api/auth/change-password", headers=H,
                    json={"old_password": "testpass123", "new_password": "newpass456"}))
check("POST /api/auth/change-password (wrong old)",
      requests.post(f"{BASE}/api/auth/change-password", headers=H,
                    json={"old_password": "wrongpw", "new_password": "anything"}),
      expect_ok=False, expect_code=401)

# Restore original password
requests.post(f"{BASE}/api/auth/change-password", headers=H,
              json={"old_password": "newpass456", "new_password": "testpass123"})
print("  ℹ️   Password restored to original")

# ════════════════════════════════════════════════════════════════
step("10 · Remove Face & Token Refresh")
check("DELETE /api/auth/remove-face",
      requests.delete(f"{BASE}/api/auth/remove-face", headers=H))
old_token = TOKEN
check("POST /api/auth/logout",
      requests.post(f"{BASE}/api/auth/logout", headers=H))

# ════════════════════════════════════════════════════════════════
print(f"\n{'═'*52}")
print(f"{BOLD}  RESULTS: {GREEN}{passed} passed{RESET}{BOLD}  |  "
      f"{RED}{failed} failed{RESET}")
print(f"{'═'*52}")
if failed == 0:
    print(f"\n  {GREEN}{BOLD}ALL TESTS PASSED ✅{RESET}\n")
else:
    print(f"\n  {YELLOW}⚠  {failed} test(s) failed – check server logs{RESET}\n")

print(f"  {CYAN}Note: Face login tests require a REAL webcam photo.{RESET}")
print(f"  {CYAN}Use the web UI at http://localhost:5000 to test face auth.{RESET}\n")
sys.exit(0 if failed == 0 else 1)
