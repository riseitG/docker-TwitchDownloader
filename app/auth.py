"""Login and user management.

- The admin account comes from WEB_USERNAME / WEB_PASSWORD (Unraid template). It cannot be changed in the UI,
  so nobody can lock themselves out. Without it, login is disabled completely.
- Further users are created in the web UI and stored in /config/users.json (PBKDF2-SHA256 password hashes).
- Sessions are signed cookies bound to a per-user "version"; changing a password, disabling or deleting a user
  invalidates all of that user's sessions.
"""
import asyncio
import base64
import hashlib
import hmac
import os
import re
import secrets
import threading
import time

import config

USERNAME = os.environ.get("WEB_USERNAME", "").strip()
PASSWORD = os.environ.get("WEB_PASSWORD", "")
ENABLED = bool(USERNAME and PASSWORD)

COOKIE = "td_session"
REMEMBER_SECONDS = 30 * 24 * 3600
SESSION_SECONDS = 12 * 3600

MAX_FAILS = 5
FAIL_WINDOW = 15 * 60

PBKDF2_ITERATIONS = 240_000
MIN_PASSWORD = 8
ROLES = ("admin", "user")
USERNAME_RE = re.compile(r"^[A-Za-z0-9_.-]{2,32}$")

# paths reachable without being logged in
PUBLIC_PATHS = {"/login.html", "/style.css", "/icon.png", "/favicon.ico", "/api/login", "/api/health", "/api/auth"}

# used when login is disabled: everybody is treated as admin
ANONYMOUS = {"username": None, "role": "admin", "builtin": True}

USERS_FILE = config.CONFIG_DIR / "users.json"

_key: bytes | None = None
_users: dict[str, dict] | None = None
_users_lock = threading.Lock()
_fails: dict[str, list[float]] = {}
_login_lock = asyncio.Lock()
_DUMMY_HASH: dict | None = None


# ------------------------------------------------------------------ password hashing
def hash_password(password: str) -> dict:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, PBKDF2_ITERATIONS)
    return {"salt": salt.hex(), "hash": digest.hex(), "iterations": PBKDF2_ITERATIONS}


def _verify_hash(record: dict, password: str) -> bool:
    try:
        digest = hashlib.pbkdf2_hmac(
            "sha256", password.encode(), bytes.fromhex(record["salt"]), int(record["iterations"])
        )
        return hmac.compare_digest(digest.hex(), record["hash"])
    except (KeyError, ValueError):
        return False


def validate_password(password: str) -> None:
    if len(password or "") < MIN_PASSWORD:
        raise ValueError(f"Passwort muss mindestens {MIN_PASSWORD} Zeichen lang sein")


# ------------------------------------------------------------------ user store
def _builtin_admin() -> dict:
    version = hashlib.sha256(f"{USERNAME}\0{PASSWORD}".encode()).hexdigest()[:16]
    return {"username": USERNAME, "role": "admin", "builtin": True, "disabled": False, "version": version}


def _load_users() -> dict[str, dict]:
    global _users
    if _users is None:
        import json

        users = {}
        try:
            for rec in json.loads(USERS_FILE.read_text(encoding="utf-8")):
                users[rec["username"].lower()] = rec
        except FileNotFoundError:
            pass
        except Exception as exc:
            print(f"[auth] Konnte {USERS_FILE} nicht lesen: {exc}")
        _users = users
    return _users


def _save_users() -> None:
    config.write_json_atomic(USERS_FILE, list(_load_users().values()))
    try:
        os.chmod(USERS_FILE, 0o600)
    except OSError:
        pass


def get_user(username: str | None) -> dict | None:
    if not username:
        return None
    if ENABLED and username.lower() == USERNAME.lower():
        return _builtin_admin()
    with _users_lock:
        rec = _load_users().get(username.lower())
        return dict(rec, builtin=False) if rec else None


def public_user(user: dict) -> dict:
    return {
        "username": user["username"],
        "role": user["role"],
        "builtin": bool(user.get("builtin")),
        "disabled": bool(user.get("disabled")),
        "created": user.get("created"),
        "last_login": user.get("last_login"),
    }


def list_users() -> list[dict]:
    with _users_lock:
        others = sorted(_load_users().values(), key=lambda u: u["username"].lower())
    result = [public_user(_builtin_admin())] if ENABLED else []
    return result + [public_user(dict(u, builtin=False)) for u in others]


def create_user(username: str, password: str, role: str) -> dict:
    username = (username or "").strip()
    if not USERNAME_RE.fullmatch(username):
        raise ValueError("Benutzername: 2–32 Zeichen, nur Buchstaben, Ziffern, . _ -")
    if role not in ROLES:
        raise ValueError("Ungültige Rolle")
    validate_password(password)
    if username.lower() == USERNAME.lower():
        raise ValueError("Dieser Name gehört dem Admin aus dem Unraid-Template")
    with _users_lock:
        users = _load_users()
        if username.lower() in users:
            raise ValueError("Benutzer existiert bereits")
        users[username.lower()] = {
            "username": username,
            "role": role,
            "disabled": False,
            "version": secrets.token_hex(8),
            "created": time.time(),
            "last_login": None,
            "password": hash_password(password),
        }
        _save_users()
        return public_user(dict(users[username.lower()], builtin=False))


def update_user(username: str, *, password: str | None = None, role: str | None = None,
                disabled: bool | None = None) -> dict:
    if ENABLED and username.lower() == USERNAME.lower():
        raise ValueError("Der Admin aus dem Unraid-Template wird nur dort geändert")
    with _users_lock:
        users = _load_users()
        rec = users.get(username.lower())
        if not rec:
            raise LookupError("Benutzer nicht gefunden")
        if password is not None:
            validate_password(password)
            rec["password"] = hash_password(password)
            rec["version"] = secrets.token_hex(8)  # log out everywhere
        if role is not None:
            if role not in ROLES:
                raise ValueError("Ungültige Rolle")
            if role != rec["role"]:
                rec["role"] = role
                rec["version"] = secrets.token_hex(8)
        if disabled is not None and bool(disabled) != bool(rec.get("disabled")):
            rec["disabled"] = bool(disabled)
            rec["version"] = secrets.token_hex(8)
        _save_users()
        return public_user(dict(rec, builtin=False))


def delete_user(username: str) -> None:
    if ENABLED and username.lower() == USERNAME.lower():
        raise ValueError("Der Admin aus dem Unraid-Template kann nicht gelöscht werden")
    with _users_lock:
        if _load_users().pop(username.lower(), None) is None:
            raise LookupError("Benutzer nicht gefunden")
        _save_users()


def change_own_password(user: dict, current: str, new: str) -> None:
    if user.get("builtin"):
        raise ValueError("Das Admin-Passwort wird im Unraid-Template geändert")
    if not check_credentials(user["username"], current):
        raise ValueError("Aktuelles Passwort ist falsch")
    update_user(user["username"], password=new)


def check_credentials(username: str, password: str) -> dict | None:
    global _DUMMY_HASH
    username = str(username or "").strip()
    password = str(password or "")
    if ENABLED and hmac.compare_digest(username.lower().encode(), USERNAME.lower().encode()):
        return _builtin_admin() if hmac.compare_digest(password.encode(), PASSWORD.encode()) else None
    with _users_lock:
        rec = _load_users().get(username.lower())
    if not rec:
        # spend the same time as a real check so usernames cannot be probed by timing
        _DUMMY_HASH = _DUMMY_HASH or hash_password(secrets.token_hex(8))
        _verify_hash(_DUMMY_HASH, password)
        return None
    if not _verify_hash(rec.get("password") or {}, password) or rec.get("disabled"):
        return None
    return dict(rec, builtin=False)


def _mark_login(username: str) -> None:
    with _users_lock:
        rec = _load_users().get(username.lower())
        if rec:
            rec["last_login"] = time.time()
            _save_users()


# ------------------------------------------------------------------ session tokens
def _signing_key() -> bytes:
    """Random per-install secret stored in /config/secret.key."""
    global _key
    if _key is None:
        path = config.CONFIG_DIR / "secret.key"
        try:
            secret = path.read_bytes()
        except FileNotFoundError:
            secret = secrets.token_bytes(32)
            path.parent.mkdir(parents=True, exist_ok=True)
            fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, "wb") as f:
                f.write(secret)
        _key = hashlib.sha256(b"td-session\0" + secret).digest()
    return _key


def _sign(user_b64: str, expires: str, nonce: str, version: str) -> str:
    msg = f"{user_b64}.{expires}.{nonce}.{version}".encode()
    return hmac.new(_signing_key(), msg, hashlib.sha256).hexdigest()


def make_token(user: dict, ttl: int) -> str:
    user_b64 = base64.urlsafe_b64encode(user["username"].encode()).decode().rstrip("=")
    expires, nonce = str(int(time.time()) + ttl), secrets.token_hex(8)
    return f"{user_b64}.{expires}.{nonce}.{_sign(user_b64, expires, nonce, user['version'])}"


def user_from_token(token: str | None) -> dict | None:
    if not token:
        return None
    try:
        user_b64, expires, nonce, sig = token.split(".")
        if int(expires) < time.time():
            return None
        username = base64.urlsafe_b64decode(user_b64 + "=" * (-len(user_b64) % 4)).decode()
    except (ValueError, UnicodeDecodeError):
        return None
    user = get_user(username)
    if not user or user.get("disabled"):
        return None
    if not hmac.compare_digest(sig.encode(), _sign(user_b64, expires, nonce, user["version"]).encode()):
        return None
    return user


# ------------------------------------------------------------------ brute-force protection
def _recent_fails(ip: str) -> list[float]:
    now = time.time()
    fails = [t for t in _fails.get(ip, []) if now - t < FAIL_WINDOW]
    if fails:
        _fails[ip] = fails
    else:
        _fails.pop(ip, None)
    return fails


def lockout_remaining(ip: str) -> int:
    fails = _recent_fails(ip)
    if len(fails) < MAX_FAILS:
        return 0
    return int(fails[0] + FAIL_WINDOW - time.time()) + 1


class LoginError(Exception):
    def __init__(self, message: str, locked: bool = False):
        super().__init__(message)
        self.locked = locked


async def attempt_login(ip: str, username: str, password: str) -> dict:
    """Returns the user or raises LoginError. Attempts are serialised and failures slowed down."""
    async with _login_lock:
        remaining = lockout_remaining(ip)
        if remaining:
            raise LoginError(f"Zu viele Fehlversuche. Bitte in {remaining // 60 + 1} Minuten erneut versuchen.", True)
        user = await asyncio.to_thread(check_credentials, username, password)
        if user:
            _fails.pop(ip, None)
            if not user.get("builtin"):
                _mark_login(user["username"])
            print(f"[auth] Login erfolgreich: {user['username']} von {ip}")
            return user
        _fails.setdefault(ip, []).append(time.time())
        left = MAX_FAILS - len(_recent_fails(ip))
        print(f"[auth] Fehlgeschlagener Login von {ip} (Benutzer: {username!r})")
        await asyncio.sleep(1)  # throttles brute force globally because the lock is held
        if left <= 0:
            raise LoginError("Zu viele Fehlversuche. Zugang für 15 Minuten gesperrt.", True)
        raise LoginError(f"Benutzername oder Passwort falsch ({left} Versuche übrig).")
