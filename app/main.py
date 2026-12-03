"""TwitchDownloader Web – FastAPI backend serving the UI and wrapping TwitchDownloaderCLI."""
import asyncio
import base64
import os
import secrets
import shutil
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import builder
import config
import twitch
from jobs import JobManager

manager = JobManager()
STATIC = Path(__file__).parent / "static"
WEB_USER = os.environ.get("WEB_USERNAME", "")
WEB_PASS = os.environ.get("WEB_PASSWORD", "")


@asynccontextmanager
async def lifespan(_app):
    config.OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    config.CONFIG_DIR.mkdir(parents=True, exist_ok=True)
    await manager.start()
    yield
    await manager.stop()


app = FastAPI(title="TwitchDownloader Web", docs_url=None, redoc_url=None, lifespan=lifespan)


@app.middleware("http")
async def basic_auth(request: Request, call_next):
    if WEB_USER and WEB_PASS and request.url.path != "/api/health":
        ok = False
        header = request.headers.get("authorization", "")
        if header.startswith("Basic "):
            try:
                user, _, pw = base64.b64decode(header[6:]).decode().partition(":")
                ok = secrets.compare_digest(user, WEB_USER) and secrets.compare_digest(pw, WEB_PASS)
            except Exception:
                ok = False
        if not ok:
            return Response(status_code=401, headers={"WWW-Authenticate": 'Basic realm="TwitchDownloader"'})
    return await call_next(request)


def bad_request(exc: Exception):
    raise HTTPException(status_code=400, detail=str(exc))


# ---------------------------------------------------------------- meta
@app.get("/api/health")
async def health():
    return {"ok": True}


@app.get("/api/version")
async def version():
    return {"cli": config.td_version(), "build": config.build_revision()}


# ---------------------------------------------------------------- settings
@app.get("/api/settings")
async def get_settings():
    return config.settings()


@app.put("/api/settings")
async def put_settings(body: dict):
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
async def create_job(req: JobRequest):
    try:
        job = builder.build_job(req.model_dump())
    except ValueError as exc:
        bad_request(exc)
    return manager.public(manager.add(job))


@app.post("/api/jobs/bulk")
async def create_bulk(req: BulkRequest):
    if req.kind not in ("vod", "clip"):
        bad_request(ValueError("kind muss vod oder clip sein"))
    settings = config.settings()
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
async def retry_job(jid: str):
    try:
        job = manager.retry(jid)
    except ValueError as exc:
        bad_request(exc)
    if not job:
        raise HTTPException(400, "Auftrag kann nicht wiederholt werden")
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
async def clear_cache():
    if manager.running_count():
        bad_request(ValueError("Während Aufträge laufen kann der Cache nicht geleert werden"))
    temp = Path(config.settings()["temp_path"])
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
