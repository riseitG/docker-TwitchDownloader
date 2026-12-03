"""Translate option dictionaries from the web UI into TwitchDownloaderCLI arguments.

Every option the UI may send is whitelisted here together with its type:
  val     free text, passed as --name=value (skipped when empty)
  int     integer
  float   decimal number
  switch  boolean that defaults to false in the CLI -> bare --name when true
  bool    boolean that defaults to true in the CLI  -> --name=false when false
  (list)  enum, value must be one of the list entries
"""
import config

_TRIM = {"beginning": "val", "ending": "val"}
_THIRD_PARTY = {"bttv": "bool", "ffz": "bool", "stv": "bool"}
_FONTSTYLE = ["normal", "bold", "italic", "bolditalic"]

SPEC = {
    "videodownload": {
        "quality": "val",
        **_TRIM,
        "threads": "int",
        "bandwidth": "int",
        "trim-mode": ["Safe", "Exact"],
    },
    "clipdownload": {
        "quality": "val",
        "bandwidth": "int",
        "encode-metadata": "bool",
    },
    "chatdownload": {
        "compression": ["None", "Gzip"],
        **_TRIM,
        "embed-images": "switch",
        **_THIRD_PARTY,
        "timestamp-format": ["Utc", "UtcFull", "Relative", "None"],
        "threads": "int",
    },
    "chatupdate": {
        "compression": ["None", "Gzip"],
        "embed-missing": "switch",
        "replace-embeds": "switch",
        **_TRIM,
        **_THIRD_PARTY,
        "timestamp-format": ["Utc", "Relative", "None"],
    },
    "chatrender": {
        "background-color": "val",
        "alt-background-color": "val",
        "highlight-user-color": "val",
        "message-color": "val",
        "chat-width": "int",
        "chat-height": "int",
        **_TRIM,
        **_THIRD_PARTY,
        "allow-unlisted-emotes": "bool",
        "sub-messages": "bool",
        "badges": "bool",
        "outline": "switch",
        "outline-size": "int",
        "font": "val",
        "font-size": "int",
        "message-fontstyle": _FONTSTYLE,
        "username-fontstyle": _FONTSTYLE,
        "timestamp": "switch",
        "generate-mask": "switch",
        "sharpening": "switch",
        "framerate": "int",
        "update-rate": "float",
        "input-args": "val",
        "output-args": "val",
        "ignore-users": "val",
        "ban-words": "val",
        "highlight-users": "val",
        "badge-filter": "int",
        "dispersion": "switch",
        "alternate-backgrounds": "switch",
        "readable-colors": "bool",
        "avatars": "switch",
        "offline": "switch",
        "emoji-vendor": ["notocolor", "twemoji", "none"],
        "skip-drive-waiting": "switch",
        **{
            f"scale-{name}": "float"
            for name in (
                "emote", "badge", "emoji", "avatar", "username", "vertical", "side-padding",
                "section-height", "word-space", "emote-space", "highlight-stroke", "highlight-indent",
            )
        },
    },
}

EXTENSIONS = {
    "videodownload": (".mp4", ".m4a"),
    "clipdownload": (".mp4",),
    "chatdownload": (".json", ".html", ".txt"),
    "chatupdate": (".json", ".html", ".txt"),
    "chatrender": (".mp4", ".mkv", ".webm", ".mov"),
}

TEMP_VERBS = {"videodownload", "clipdownload", "chatdownload", "chatupdate", "chatrender"}
FFMPEG_VERBS = {"videodownload", "clipdownload", "chatrender"}


def _truthy(value) -> bool:
    if isinstance(value, str):
        return value.strip().lower() in ("1", "true", "yes", "on")
    return bool(value)


def option_args(verb: str, options: dict) -> list[str]:
    spec = SPEC[verb]
    args: list[str] = []
    for name, value in (options or {}).items():
        kind = spec.get(name)
        if kind is None or value is None:
            continue
        flag = f"--{name}"
        if kind == "switch":
            if _truthy(value):
                args.append(flag)
        elif kind == "bool":
            if not _truthy(value):
                args.append(f"{flag}=false")
        elif kind == "int":
            try:
                args.append(f"{flag}={int(float(value))}")
            except (TypeError, ValueError):
                raise ValueError(f"Ungültige Zahl für {name}")
        elif kind == "float":
            try:
                args.append(f"{flag}={float(value):g}")
            except (TypeError, ValueError):
                raise ValueError(f"Ungültige Zahl für {name}")
        elif isinstance(kind, list):
            if value not in kind:
                raise ValueError(f"Ungültiger Wert für {name}")
            args.append(f"{flag}={value}")
        else:  # val
            text = str(value)
            if text.strip():
                args.append(f"{flag}={text}")
    return args


def common_args(verb: str, settings: dict) -> list[str]:
    args = [
        f"--collision={settings['collision']}",
        "--banner=false",
        "--log-level=Status,Info,Warning,Error",
    ]
    if verb in TEMP_VERBS:
        args.append(f"--temp-path={config.temp_path(settings)}")
    if verb in FFMPEG_VERBS:
        args.append(f"--ffmpeg-path={config.FFMPEG_PATH}")
    if verb == "videodownload" and settings.get("oauth"):
        args.append(f"--oauth={settings['oauth']}")
    return args


def redact(args: list[str]) -> list[str]:
    return ["--oauth=***" if a.startswith("--oauth=") else a for a in args]
