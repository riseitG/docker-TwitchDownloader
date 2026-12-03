"""TwitchDownloader Web – FastAPI backend serving the UI and wrapping TwitchDownloaderCLI."""
import asyncio
import shutil
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import auth
import builder
import config
import twitch
from jobs import JobManager

manager = JobManager()
STATIC = Path(__file__).parent / "static"


@asynccontextmanager
async def lifespan(_app):
    config.OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    config.CONFIG_DIR.mkdir(parents=True, exist_ok=True)
    if auth.ENABLED:
        auth._signing_key()  # create the secret key at startup
        extra = len(auth.list_users()) - 1
        print(f"[auth] Login aktiv. Admin: {auth.USERNAME!r}, weitere Benutzer: {extra}")
    else:
        print("[auth] WARNUNG: Kein Login aktiv (WEB_USERNAME/WEB_PASSWORD nicht gesetzt). Nicht ins Internet stellen!")
    await manager.start()
    yield
    await manager.stop()


app = FastAPI(title="TwitchDownloader Web", docs_url=None, redoc_url=None, lifespan=lifespan)


SECURITY_HEADERS = {
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
}


def _session_user(request: Request) -> dict | None:
    # Only the session cookie counts: every password check goes through the throttled /api/login.
    if not auth.ENABLED:
        return auth.ANONYMOUS
    return auth.user_from_token(request.cookies.get(auth.COOKIE))


def current_user(request: Request) -> dict:
    user = getattr(request.state, "user", None)
    if user is None:
        if auth.ENABLED:
            raise HTTPException(401, "Nicht angemeldet")
        return auth.ANONYMOUS
    return user


def require_admin(request: Request) -> dict:
    user = current_user(request)
    if user["role"] != "admin":
        raise HTTPException(403, "Nur für Admins")
    return user


@app.middleware("http")
async def login_required(request: Request, call_next):
    path = request.url.path
    user = _session_user(request)
    request.state.user = user
    if not user and path not in auth.PUBLIC_PATHS:
        if path.startswith("/api/"):
            response = JSONResponse({"detail": "Nicht angemeldet"}, status_code=401)
        else:
            response = RedirectResponse("/login.html", status_code=303)
    elif auth.ENABLED and user and path == "/login.html":
        response = RedirectResponse("/", status_code=303)
    else:
        response = await call_next(request)
    for name, value in SECURITY_HEADERS.items():
        response.headers.setdefault(name, value)
    if path in ("/", "/index.html", "/login.html") or path.startswith("/api/"):
        response.headers.setdefault("Cache-Control", "no-store")
    return response


def bad_request(exc: Exception):
    raise HTTPException(status_code=400, detail=str(exc))


# ---------------------------------------------------------------- meta
@app.get("/api/health")
async def health():
    return {"ok": True}


@app.get("/api/version")
async def version():
    return {"cli": config.td_version(), "build": config.build_revision(), "auth": auth.ENABLED}


# ---------------------------------------------------------------- login
class LoginRequest(BaseModel):
    username: str
    password: str
    remember: bool = False


@app.get("/api/auth")
async def auth_status(request: Request):
    return {"enabled": auth.ENABLED, "authenticated": request.state.user is not None}


@app.post("/api/login")
async def login(req: LoginRequest, request: Request):
    if not auth.ENABLED:
        return {"ok": True}
    ip = request.client.host if request.client else "unknown"
    try:
        user = await auth.attempt_login(ip, req.username, req.password)
    except auth.LoginError as exc:
        raise HTTPException(status_code=429 if exc.locked else 401, detail=str(exc))
    ttl = auth.REMEMBER_SECONDS if req.remember else auth.SESSION_SECONDS
    response = JSONResponse({"ok": True})
    response.set_cookie(
        auth.COOKIE,
        auth.make_token(user, ttl),
        max_age=ttl if req.remember else None,
        httponly=True,
        samesite="lax",  # not sent with cross-site POST/PUT/DELETE -> no CSRF
        secure=request.url.scheme == "https",
        path="/",
    )
    return response


@app.post("/api/logout")
async def logout():
    response = JSONResponse({"ok": True})
    response.delete_cookie(auth.COOKIE, path="/")
    return response


# ---------------------------------------------------------------- account & users
class PasswordChange(BaseModel):
    current: str
    new: str


class UserCreate(BaseModel):
    username: str
    password: str
    role: str = "user"


class UserUpdate(BaseModel):
    password: str | None = None
    role: str | None = None
    disabled: bool | None = None


def _users_enabled():
    if not auth.ENABLED:
        bad_request(ValueError("Zuerst im Unraid-Template WEB_USERNAME und WEB_PASSWORD für den Admin setzen"))


@app.get("/api/me")
async def me(request: Request):
    user = current_user(request)
    return {**auth.public_user(user), "auth_enabled": auth.ENABLED} if user["username"] else {
        "username": None, "role": "admin", "builtin": True, "auth_enabled": False}


@app.post("/api/me/password")
async def change_password(req: PasswordChange, request: Request):
    _users_enabled()
    user = current_user(request)
    try:
        await asyncio.to_thread(auth.change_own_password, user, req.current, req.new)
    except ValueError as exc:
        bad_request(exc)
    # the old session is invalid now: issue a fresh cookie so the user stays logged in
    fresh = auth.get_user(user["username"])
    response = JSONResponse({"ok": True})
    response.set_cookie(auth.COOKIE, auth.make_token(fresh, auth.SESSION_SECONDS), httponly=True,
                        samesite="lax", secure=request.url.scheme == "https", path="/")
    return response


@app.get("/api/users")
async def users_list(request: Request):
    require_admin(request)
    return auth.list_users()


@app.post("/api/users")
async def users_create(req: UserCreate, request: Request):
    require_admin(request)
    _users_enabled()
    try:
        return await asyncio.to_thread(auth.create_user, req.username, req.password, req.role)
    except ValueError as exc:
        bad_request(exc)


@app.patch("/api/users/{username}")
async def users_update(username: str, req: UserUpdate, request: Request):
    admin = require_admin(request)
    _users_enabled()
    if username.lower() == (admin["username"] or "").lower() and (req.role == "user" or req.disabled):
        bad_request(ValueError("Du kannst dich nicht selbst herabstufen oder deaktivieren"))
    try:
        return await asyncio.to_thread(
            auth.update_user, username, password=req.password, role=req.role, disabled=req.disabled
        )
    except LookupError as exc:
        raise HTTPException(404, str(exc))
    except ValueError as exc:
        bad_request(exc)


@app.delete("/api/users/{username}")
async def users_delete(username: str, request: Request):
    admin = require_admin(request)
    if username.lower() == (admin["username"] or "").lower():
        bad_request(ValueError("Du kannst dich nicht selbst löschen"))
    try:
        auth.delete_user(username)
    except LookupError as exc:
        raise HTTPException(404, str(exc))
    except ValueError as exc:
        bad_request(exc)
    return {"ok": True}


# ---------------------------------------------------------------- settings
@app.get("/api/settings")
async def get_settings(request: Request):
    settings = {**config.settings(), "temp_effective": config.temp_path()}
    if current_user(request)["role"] != "admin":
        # normal users must not see the OAuth token
        settings["oauth"] = ""
    return settings


@app.put("/api/settings")
async def put_settings(body: dict, request: Request):
    require_admin(request)
    try:
        return config.save_settings(body)
    except ValueError as exc:
        bad_request(exc)


# ---------------------------------------------------------------- twitch info
@app.get("/api/info")
async def get_info(url: str, kind: str = "auto"):
    settings = config.settings()
    try:
        info = await twitch.info(url, kind, settings.get("oauth", ""))
    except (ValueError, LookupError) as exc:
        raise HTTPException(status_code=404 if isinstance(exc, LookupError) else 400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Twitch-Abfrage fehlgeschlagen: {exc}")
    info["names"] = {
        key: config.sanitize_filename(twitch.render_template(tpl, info))
        for key, tpl in settings["templates"].items()
    }
    return info


# ---------------------------------------------------------------- jobs
class JobRequest(BaseModel):
    verb: str
    ext: str
    source: str | None = None
    input: str | None = None
    filename: str | None = None
    options: dict = {}
    meta: dict = {}
    render_after: bool = False


class BulkRequest(BaseModel):
    kind: str  # "vod" | "clip"
    urls: list[str]
    options: dict = {}
    ext: str = ".mp4"
    with_chat: bool = False
    chat_options: dict = {}
    render_after: bool = False


@app.get("/api/jobs")
async def list_jobs():
    return [manager.public(j) for j in manager.jobs.values()]


@app.post("/api/jobs")
async def create_job(req: JobRequest, request: Request):
    try:
        job = builder.build_job(req.model_dump())
    except ValueError as exc:
        bad_request(exc)
    job["created_by"] = current_user(request)["username"]
    return manager.public(manager.add(job))


@app.post("/api/jobs/bulk")
async def create_bulk(req: BulkRequest, request: Request):
    if req.kind not in ("vod", "clip"):
        bad_request(ValueError("kind muss vod oder clip sein"))
    settings = config.settings()
    username = current_user(request)["username"]
    urls = [u.strip() for u in req.urls if u.strip()]
    created, errors = [], []

    async def lookup(url):
        try:
            return url, await twitch.info(url, req.kind, settings.get("oauth", "")), None
        except Exception as exc:
            return url, None, str(exc)

    sem = asyncio.Semaphore(4)

    async def limited(url):
        async with sem:
            return await lookup(url)

    for url, info, err in await asyncio.gather(*(limited(u) for u in urls)):
        if err:
            errors.append({"url": url, "error": err})
            continue
        meta = {"title": info["title"], "channel": info["channel"], "thumbnail": info["thumbnail"]}
        tpl = settings["templates"]["vod" if req.kind == "vod" else "clip"]
        try:
            job = builder.build_job({
                "verb": "videodownload" if req.kind == "vod" else "clipdownload",
                "source": info["id"],
                "filename": twitch.render_template(tpl, info),
                "ext": req.ext,
                "options": req.options,
                "meta": meta,
            })
            job["created_by"] = username
            created.append(manager.public(manager.add(job)))
            if req.with_chat:
                chat = builder.build_job({
                    "verb": "chatdownload",
                    "source": info["id"],
                    "filename": twitch.render_template(settings["templates"]["chat"], info),
                    "ext": ".json",
                    "options": req.chat_options,
                    "meta": meta,
                    "render_after": req.render_after,
                })
                chat["created_by"] = username
                created.append(manager.public(manager.add(chat)))
        except ValueError as exc:
            errors.append({"url": url, "error": str(exc)})
    return {"created": created, "errors": errors}


@app.get("/api/jobs/{jid}")
async def get_job(jid: str):
    job = manager.get(jid)
    if not job:
        raise HTTPException(404, "Auftrag nicht gefunden")
    return manager.public(job, with_log=True)


@app.post("/api/jobs/{jid}/cancel")
async def cancel_job(jid: str):
    manager.cancel(jid)
    return {"ok": True}


@app.post("/api/jobs/{jid}/retry")
async def retry_job(jid: str, request: Request):
    try:
        job = manager.retry(jid)
    except ValueError as exc:
        bad_request(exc)
    if not job:
        raise HTTPException(400, "Auftrag kann nicht wiederholt werden")
    job["created_by"] = current_user(request)["username"]
    return manager.public(job)


@app.delete("/api/jobs/{jid}")
async def delete_job(jid: str):
    manager.remove(jid)
    return {"ok": True}


@app.post("/api/jobs-clear")
async def clear_jobs():
    manager.clear_finished()
    return {"ok": True}


# ---------------------------------------------------------------- files
def _resolve(rel: str) -> Path:
    try:
        return config.resolve_in_output(rel)
    except ValueError as exc:
        bad_request(exc)


@app.get("/api/files")
async def list_files(path: str = ""):
    folder = _resolve(path)
    if not folder.is_dir():
        raise HTTPException(404, "Ordner nicht gefunden")
    entries = []
    for entry in folder.iterdir():
        if entry.name.startswith("."):
            continue
        try:
            st = entry.stat()
        except OSError:
            continue
        entries.append({
            "name": entry.name,
            "path": config.rel_to_output(entry),
            "dir": entry.is_dir(),
            "size": st.st_size if entry.is_file() else None,
            "mtime": st.st_mtime,
        })
    entries.sort(key=lambda e: (not e["dir"], e["name"].lower()))
    rel = "" if folder == config.OUTPUT_DIR.resolve() else config.rel_to_output(folder)
    free = shutil.disk_usage(folder)
    return {"path": rel, "entries": entries, "free": free.free, "total": free.total}


@app.get("/api/files/download")
async def download_file(path: str, inline: bool = False):
    file = _resolve(path)
    if not file.is_file():
        raise HTTPException(404, "Datei nicht gefunden")
    return FileResponse(file, filename=file.name, content_disposition_type="inline" if inline else "attachment")


@app.delete("/api/files")
async def delete_file(path: str):
    target = _resolve(path)
    if target == config.OUTPUT_DIR.resolve():
        bad_request(ValueError("Der Hauptordner kann nicht gelöscht werden"))
    if target.is_dir():
        shutil.rmtree(target)
    elif target.exists():
        target.unlink()
    else:
        raise HTTPException(404, "Nicht gefunden")
    return {"ok": True}


class MoveRequest(BaseModel):
    src: str
    dest_dir: str = ""


class MkdirRequest(BaseModel):
    parent: str = ""
    name: str


def _in_use(target: Path) -> bool:
    """True if a queued or running job reads or writes the path (or something inside it)."""
    for job in manager.jobs.values():
        if job["status"] not in ("queued", "running"):
            continue
        for p in (job.get("output"), job.get("input")):
            if not p:
                continue
            try:
                path = Path(p).resolve()
            except OSError:
                continue
            if path == target or target in path.parents:
                return True
    return False


@app.post("/api/files/move")
async def move_file(req: MoveRequest):
    root = config.OUTPUT_DIR.resolve()
    src = _resolve(req.src)
    dest_dir = _resolve(req.dest_dir)
    if src == root:
        bad_request(ValueError("Der Hauptordner kann nicht verschoben werden"))
    if not src.exists():
        raise HTTPException(404, "Quelle nicht gefunden")
    if not dest_dir.is_dir():
        raise HTTPException(404, "Zielordner nicht gefunden")
    if src.parent == dest_dir:
        return {"path": config.rel_to_output(src), "moved": False}
    if src.is_dir() and (dest_dir == src or src in dest_dir.parents):
        bad_request(ValueError("Ein Ordner kann nicht in sich selbst verschoben werden"))
    target = dest_dir / src.name
    if target.exists():
        raise HTTPException(409, f"Im Ziel gibt es bereits „{src.name}“")
    if _in_use(src):
        raise HTTPException(409, "Wird gerade von einem laufenden oder wartenden Auftrag verwendet")
    await asyncio.to_thread(shutil.move, str(src), str(target))
    return {"path": config.rel_to_output(target), "moved": True}


class RenameRequest(BaseModel):
    path: str
    name: str


@app.post("/api/files/rename")
async def rename_file(req: RenameRequest):
    src = _resolve(req.path)
    if src == config.OUTPUT_DIR.resolve():
        bad_request(ValueError("Der Hauptordner kann nicht umbenannt werden"))
    if not src.exists():
        raise HTTPException(404, "Nicht gefunden")
    raw = req.name.strip()
    name = config.sanitize_filename(raw)
    if not raw or raw in (".", "..") or "/" in raw or "\\" in raw or name.startswith("."):
        bad_request(ValueError("Ungültiger Name (keine / \\ und nicht mit . beginnen)"))
    if name == src.name:
        return {"path": config.rel_to_output(src), "renamed": False}
    target = src.parent / name
    # allow changing only upper/lower case on case-insensitive file systems
    if target.exists() and not (name.lower() == src.name.lower()):
        raise HTTPException(409, f"„{name}“ existiert bereits")
    if _in_use(src):
        raise HTTPException(409, "Wird gerade von einem laufenden oder wartenden Auftrag verwendet")
    src.rename(target)
    return {"path": config.rel_to_output(target), "renamed": True}


@app.post("/api/files/mkdir")
async def make_dir(req: MkdirRequest):
    parent = _resolve(req.parent)
    if not parent.is_dir():
        raise HTTPException(404, "Ordner nicht gefunden")
    name = config.sanitize_filename(req.name.strip())
    if not req.name.strip() or name.startswith("."):
        bad_request(ValueError("Ungültiger Ordnername"))
    target = parent / name
    if target.exists():
        raise HTTPException(409, f"„{name}“ existiert bereits")
    target.mkdir()
    return {"path": config.rel_to_output(target)}


@app.get("/api/chatfiles")
async def chat_files():
    root = config.OUTPUT_DIR.resolve()
    found = []
    for pattern in ("*.json", "*.json.gz"):
        for file in root.rglob(pattern):
            rel = config.rel_to_output(file)
            if any(part.startswith(".") for part in Path(rel).parts):
                continue
            try:
                found.append({"path": rel, "size": file.stat().st_size, "mtime": file.stat().st_mtime})
            except OSError:
                pass
            if len(found) >= 3000:
                break
    found.sort(key=lambda f: f["mtime"], reverse=True)
    return found


@app.post("/api/upload")
async def upload(file: UploadFile = File(...)):
    dest_dir = config.OUTPUT_DIR / "uploads"
    dest_dir.mkdir(parents=True, exist_ok=True)
    name = config.sanitize_filename(Path(file.filename or "upload.json").name)
    dest = dest_dir / name
    counter = 1
    while dest.exists():
        stem, dot, ext = name.partition(".")
        dest = dest_dir / f"{stem} ({counter}){dot}{ext}"
        counter += 1
    with open(dest, "wb") as f:
        while chunk := await file.read(1024 * 1024):
            f.write(chunk)
    return {"path": config.rel_to_output(dest)}


# ---------------------------------------------------------------- misc
@app.get("/api/fonts")
async def fonts():
    families = set()
    try:
        proc = await asyncio.create_subprocess_exec(
            "fc-list", ":", "family", stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL
        )
        out, _ = await proc.communicate()
        for line in out.decode("utf-8", "replace").splitlines():
            for fam in line.split(","):
                fam = fam.strip()
                if fam:
                    families.add(fam)
    except FileNotFoundError:
        pass
    return ["Inter Embedded", *sorted(families, key=str.lower)]


@app.post("/api/cache/clear")
async def clear_cache(request: Request):
    require_admin(request)
    if manager.running_count():
        bad_request(ValueError("Während Aufträge laufen kann der Cache nicht geleert werden"))
    temp = Path(config.temp_path())
    removed = 0
    if temp.is_dir():
        for entry in temp.iterdir():
            try:
                shutil.rmtree(entry) if entry.is_dir() else entry.unlink()
                removed += 1
            except OSError:
                pass
    return {"removed": removed}


app.mount("/", StaticFiles(directory=STATIC, html=True), name="static")
