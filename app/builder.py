"""Turn a request from the web UI into a queued job (CLI arguments + display metadata)."""
import time
import uuid
from pathlib import Path

import cli
import config
import twitch

DOWNLOAD_VERBS = {"videodownload", "clipdownload", "chatdownload"}

TYPE_LABELS = {
    "videodownload": "VOD",
    "clipdownload": "Clip",
    "chatdownload": "Chat",
    "chatupdate": "Chat-Update",
    "chatrender": "Chat-Render",
}


def build_job(req: dict) -> dict:
    verb = req.get("verb")
    if verb not in config.VERBS:
        raise ValueError("Unbekannter Auftragstyp")
    settings = config.settings()
    options = dict(req.get("options") or {})

    ext = str(req.get("ext") or "").lower()
    if not ext.startswith("."):
        ext = "." + ext
    if ext not in cli.EXTENSIONS[verb]:
        raise ValueError(f"Dateiendung {ext} ist für diesen Typ nicht erlaubt")
    if verb in ("chatdownload", "chatupdate"):
        if ext != ".json":
            options.pop("compression", None)
        elif options.get("compression") == "Gzip":
            ext = ".json.gz"

    folder = config.OUTPUT_DIR / config.safe_subdir(settings["folders"][verb])
    stem = config.sanitize_filename(req.get("filename") or "")
    output = folder / f"{stem}{ext}"

    args = [verb]
    input_path = None
    source = None
    if verb in DOWNLOAD_VERBS:
        kind = {"videodownload": "vod", "clipdownload": "clip"}.get(verb, "auto")
        _, source = twitch.detect(str(req.get("source") or ""), kind)
        args.append(f"--id={source}")
    else:
        input_path = config.resolve_in_output(req.get("input") or "")
        if not input_path.is_file():
            raise ValueError("Eingabedatei nicht gefunden")
        if not (input_path.name.endswith(".json") or input_path.name.endswith(".json.gz")):
            raise ValueError("Eingabedatei muss .json oder .json.gz sein")
        args.append(f"--input={input_path}")
    args.append(f"--output={output}")
    args += cli.option_args(verb, options)
    args += cli.common_args(verb, settings)

    meta = req.get("meta") or {}
    followups = []
    if verb == "chatdownload" and req.get("render_after") and ext in (".json", ".json.gz"):
        followups.append({"verb": "chatrender"})

    return {
        "id": uuid.uuid4().hex[:12],
        "verb": verb,
        "type_label": TYPE_LABELS[verb],
        "status": "queued",
        "progress": None,
        "status_text": "In Warteschlange",
        "title": str(meta.get("title") or (input_path.name if input_path else source) or stem),
        "channel": str(meta.get("channel") or ""),
        "thumbnail": str(meta.get("thumbnail") or ""),
        "source": source,
        "input": str(input_path) if input_path else None,
        "output": str(output),
        "args": args,
        "followups": followups,
        "request": {**req, "options": req.get("options") or {}},
        "created": time.time(),
        "started": None,
        "finished": None,
        "returncode": None,
        "log": [],
    }


def build_render_followup(chat_job: dict) -> dict:
    """Create the chat render job that follows a finished chat download."""
    defaults = config.settings().get("render_defaults") or {}
    chat_output = Path(chat_job["output"])
    stem = chat_output.name
    for suffix in (".json.gz", ".json"):
        if stem.endswith(suffix):
            stem = stem[: -len(suffix)]
    return build_job({
        "verb": "chatrender",
        "input": config.rel_to_output(chat_output),
        "filename": stem,
        "ext": defaults.get("ext") or ".mp4",
        "options": defaults.get("options") or {},
        "meta": {
            "title": chat_job.get("title"),
            "channel": chat_job.get("channel"),
            "thumbnail": chat_job.get("thumbnail"),
        },
    })
