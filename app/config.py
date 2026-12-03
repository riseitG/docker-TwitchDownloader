"""Paths, persistent settings and small helpers shared by the web app."""
import copy
import json
import os
import re
import shutil
import threading
from pathlib import Path

OUTPUT_DIR = Path(os.environ.get("OUTPUT_DIR", "/output"))
CONFIG_DIR = Path(os.environ.get("CONFIG_DIR", "/config"))
CLI_PATH = os.environ.get("TD_CLI", "/app/bin/TwitchDownloaderCLI")
FFMPEG_PATH = shutil.which("ffmpeg") or "/usr/bin/ffmpeg"
TEMP_MOUNT = Path(os.environ.get("TEMP_DIR", "/temp"))
LEGACY_TEMP = str(CONFIG_DIR / "temp")
SETTINGS_FILE = CONFIG_DIR / "settings.json"
JOBS_FILE = CONFIG_DIR / "jobs.json"

VERBS = ("videodownload", "clipdownload", "chatdownload", "chatupdate", "chatrender")
COLLISION_MODES = ("Rename", "Overwrite", "Exit")

DEFAULTS = {
    "oauth": "",
    "collision": "Rename",
    # "" = automatic: /temp if it is mapped as a volume, otherwise /config/temp
    "temp_path": "",
    "folders": {
        "videodownload": "vods",
        "clipdownload": "clips",
        "chatdownload": "chats",
        "chatupdate": "chats",
        "chatrender": "renders",
    },
    "templates": {
        "vod": "[date]_[channel]_[title]",
        "clip": "[date]_[channel]_[title]",
        "chat": "[date]_[channel]_[id]_chat",
    },
    "limits": {
        "videodownload": 2,
        "clipdownload": 3,
        "chatdownload": 2,
        "chatupdate": 2,
        "chatrender": 1,
    },
    # Used for "render chat after download"; edited on the Chat Render page.
    "render_defaults": {"ext": ".mp4", "codec": "h264", "options": {}},
}

_lock = threading.Lock()
_cache = None


def _merge(base, over):
    out = copy.deepcopy(base)
    for key, value in (over or {}).items():
        if isinstance(value, dict) and isinstance(out.get(key), dict) and key != "options":
            out[key] = _merge(out[key], value)
        else:
            out[key] = copy.deepcopy(value)
    return out


def write_json_atomic(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


def settings() -> dict:
    global _cache
    with _lock:
        if _cache is None:
            stored = {}
            try:
                stored = json.loads(SETTINGS_FILE.read_text(encoding="utf-8"))
            except FileNotFoundError:
                pass
            except Exception as exc:  # corrupt file: fall back to defaults
                print(f"Could not read {SETTINGS_FILE}: {exc}")
            _cache = _merge(DEFAULTS, stored)
        return _cache


def save_settings(new: dict) -> dict:
    global _cache
    merged = _merge(DEFAULTS, new)
    if merged["collision"] not in COLLISION_MODES:
        raise ValueError("Ungültiger Kollisionsmodus")
    for verb in VERBS:
        merged["folders"][verb] = safe_subdir(str(merged["folders"].get(verb, "")))
        try:
            merged["limits"][verb] = max(1, min(20, int(merged["limits"].get(verb, 1))))
        except (TypeError, ValueError):
            raise ValueError("Ungültiges Parallel-Limit")
    merged.pop("temp_effective", None)
    temp = str(merged.get("temp_path") or "").strip()
    if len(temp) > 1:
        temp = temp.rstrip("/")
    if temp and not temp.startswith("/"):
        raise ValueError("Temp-Pfad muss absolut sein (oder leer für automatisch)")
    merged["temp_path"] = temp
    merged["oauth"] = str(merged.get("oauth") or "").strip().removeprefix("oauth:")
    for key in ("vod", "clip", "chat"):
        merged["templates"][key] = str(merged["templates"].get(key) or DEFAULTS["templates"][key])
    with _lock:
        write_json_atomic(SETTINGS_FILE, merged)
        _cache = merged
    return merged


def _is_mounted(path: Path) -> bool:
    try:
        with open("/proc/self/mounts", encoding="utf-8") as f:
            for line in f:
                parts = line.split()
                if len(parts) > 1 and parts[1] == str(path):
                    return True
    except OSError:
        pass
    return os.path.ismount(path)


def temp_path(current: dict | None = None) -> str:
    """The temp/cache folder actually passed to TwitchDownloaderCLI --temp-path."""
    chosen = str((current or settings()).get("temp_path") or "").strip()
    # the old default (/config/temp) counts as automatic, so a newly mapped /temp is picked up
    if chosen and chosen != LEGACY_TEMP:
        return chosen
    if _is_mounted(TEMP_MOUNT):
        return str(TEMP_MOUNT)
    return LEGACY_TEMP


def td_version() -> str:
    try:
        return Path("/app/TD_VERSION").read_text().strip()
    except OSError:
        return "unknown"


def build_revision() -> str:
    try:
        return Path("/app/BUILD_REVISION").read_text().strip()[:12]
    except OSError:
        return "dev"


def safe_subdir(value: str) -> str:
    parts = [p for p in re.split(r"[\\/]+", value) if p not in ("", ".", "..")]
    return "/".join(sanitize_filename(p) for p in parts)


_BAD_CHARS = re.compile(r'[<>:"/\\|?*\x00-\x1f]')


def sanitize_filename(name: str) -> str:
    name = _BAD_CHARS.sub("_", str(name))
    name = re.sub(r"\s+", " ", name).strip().strip(".")
    return name[:180] or "download"


def resolve_in_output(rel: str) -> Path:
    """Resolve a user supplied relative path and make sure it stays inside OUTPUT_DIR."""
    root = OUTPUT_DIR.resolve()
    path = (root / str(rel or "").lstrip("/\\")).resolve()
    if path != root and root not in path.parents:
        raise ValueError("Pfad liegt außerhalb des Download-Ordners")
    return path


def rel_to_output(path: Path) -> str:
    return str(Path(path).resolve().relative_to(OUTPUT_DIR.resolve())).replace("\\", "/")
