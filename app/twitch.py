"""Metadata lookups against Twitch's public GQL API (the same API TwitchDownloader uses).

Only used to show info cards, quality lists and to build file names; the actual
downloading is always done by TwitchDownloaderCLI.
"""
import random
import re
from datetime import datetime

import httpx

GQL_URL = "https://gql.twitch.tv/gql"
CLIENT_ID = "kimne78kx3ncx6brgo4mv6wki5h1ko"

_VOD_URL = re.compile(r"twitch\.tv/(?:[\w-]+/)?(?:videos?|v)/(\d+)", re.I)
_CLIP_URL = re.compile(r"(?:clips\.twitch\.tv/(?:embed\?clip=)?|twitch\.tv/[\w-]+/clip/)([\w-]+)", re.I)
_SLUG = re.compile(r"[A-Za-z0-9_-]+")


def parse_vod_id(text: str):
    text = (text or "").strip()
    if text.isdigit():
        return text
    m = _VOD_URL.search(text)
    return m.group(1) if m else None


def parse_clip_slug(text: str):
    text = (text or "").strip()
    m = _CLIP_URL.search(text)
    if m:
        return m.group(1)
    if _SLUG.fullmatch(text) and not text.isdigit():
        return text
    return None


def detect(text: str, kind: str = "auto"):
    """Return (kind, id) for a VOD id/url or a clip slug/url."""
    if kind in ("auto", "vod"):
        vid = parse_vod_id(text)
        if vid:
            return "vod", vid
    if kind in ("auto", "clip"):
        slug = parse_clip_slug(text)
        if slug:
            return "clip", slug
    raise ValueError("Keine gültige Twitch-VOD- oder Clip-URL/ID")


async def _gql(client: httpx.AsyncClient, payload: dict, oauth: str = "") -> dict:
    headers = {"Client-ID": CLIENT_ID}
    if oauth:
        headers["Authorization"] = f"OAuth {oauth}"
    r = await client.post(GQL_URL, json=payload, headers=headers)
    if r.status_code == 401 and oauth:  # bad token: retry anonymously
        return await _gql(client, payload)
    r.raise_for_status()
    data = r.json()
    if isinstance(data, dict) and data.get("errors") and not data.get("data"):
        raise RuntimeError(data["errors"][0].get("message", "GQL Fehler"))
    return data


async def _vod_qualities(client, vod_id: str, oauth: str) -> list[dict]:
    payload = {
        "operationName": "PlaybackAccessToken_Template",
        "query": (
            "query PlaybackAccessToken_Template($login: String!, $isLive: Boolean!, $vodID: ID!, "
            "$isVod: Boolean!, $playerType: String!) { streamPlaybackAccessToken(channelName: $login, "
            'params: {platform: "web", playerBackend: "mediaplayer", playerType: $playerType}) '
            "@include(if: $isLive) { value signature __typename } videoPlaybackAccessToken(id: $vodID, "
            'params: {platform: "web", playerBackend: "mediaplayer", playerType: $playerType}) '
            "@include(if: $isVod) { value signature __typename } }"
        ),
        "variables": {"isLive": False, "login": "", "isVod": True, "vodID": vod_id, "playerType": "embed"},
    }
    data = await _gql(client, payload, oauth)
    token = ((data.get("data") or {}).get("videoPlaybackAccessToken")) or {}
    if not token.get("value"):
        return []
    params = {
        "nauth": token["value"],
        "nauthsig": token["signature"],
        "token": token["value"],
        "sig": token["signature"],
        "allow_source": "true",
        "allow_audio_only": "true",
        "player": "twitchweb",
        "playlist_include_framerate": "true",
        "p": str(random.randint(100000, 999999)),
    }
    r = await client.get(f"https://usher.ttvnw.net/vod/{vod_id}.m3u8", params=params)
    if r.status_code != 200:
        return []
    qualities, seen = [], set()
    for line in r.text.splitlines():
        if not line.startswith("#EXT-X-MEDIA"):
            continue
        m = re.search(r'NAME="([^"]+)"', line)
        if not m:
            continue
        name = m.group(1)
        is_source = "source" in name.lower()
        clean = re.sub(r"\s*\(source\)\s*", "", name, flags=re.I).strip()
        if "audio" in clean.lower():
            value, label = "audio", "Nur Audio (m4a)"
        else:
            value, label = clean, clean + (" (Source)" if is_source else "")
        if value not in seen:
            seen.add(value)
            qualities.append({"value": value, "label": label})
    # audio last
    qualities.sort(key=lambda q: q["value"] == "audio")
    return qualities


async def vod_info(vod_id: str, oauth: str = "") -> dict:
    query = (
        'query{video(id:"%s"){id,title,thumbnailURLs(height:360,width:640),createdAt,lengthSeconds,'
        "owner{id,login,displayName},viewCount,game{id,displayName},description}}" % vod_id
    )
    async with httpx.AsyncClient(timeout=20) as client:
        data = await _gql(client, {"query": query, "variables": {}}, oauth)
        video = (data.get("data") or {}).get("video")
        if not video:
            raise LookupError("VOD nicht gefunden (gelöscht oder privat?)")
        try:
            qualities = await _vod_qualities(client, vod_id, oauth)
        except Exception:
            qualities = []
    owner = video.get("owner") or {}
    thumbs = video.get("thumbnailURLs") or []
    return {
        "kind": "vod",
        "id": vod_id,
        "title": video.get("title") or "",
        "channel": owner.get("displayName") or owner.get("login") or "",
        "login": owner.get("login") or "",
        "created": video.get("createdAt") or "",
        "length": int(video.get("lengthSeconds") or 0),
        "views": video.get("viewCount") or 0,
        "game": ((video.get("game") or {}).get("displayName")) or "",
        "thumbnail": thumbs[0] if thumbs else "",
        "qualities": qualities,
    }


async def clip_info(slug: str, oauth: str = "") -> dict:
    query = (
        'query{clip(slug:"%s"){id,slug,title,thumbnailURL,createdAt,durationSeconds,viewCount,'
        "broadcaster{id,login,displayName},game{id,displayName},videoQualities{frameRate,quality}}}" % slug
    )
    async with httpx.AsyncClient(timeout=20) as client:
        data = await _gql(client, {"query": query, "variables": {}}, oauth)
    clip = (data.get("data") or {}).get("clip")
    if not clip:
        raise LookupError("Clip nicht gefunden")
    qualities = []
    for q in clip.get("videoQualities") or []:
        try:
            res, fps = q.get("quality"), round(float(q.get("frameRate") or 0))
        except (TypeError, ValueError):
            continue
        value = f"{res}p{fps}" if fps else f"{res}p"
        if value not in [x["value"] for x in qualities]:
            qualities.append({"value": value, "label": value})
    b = clip.get("broadcaster") or {}
    return {
        "kind": "clip",
        "id": slug,
        "title": clip.get("title") or "",
        "channel": b.get("displayName") or b.get("login") or "",
        "login": b.get("login") or "",
        "created": clip.get("createdAt") or "",
        "length": int(clip.get("durationSeconds") or 0),
        "views": clip.get("viewCount") or 0,
        "game": ((clip.get("game") or {}).get("displayName")) or "",
        "thumbnail": clip.get("thumbnailURL") or "",
        "qualities": qualities,
    }


async def info(text: str, kind: str = "auto", oauth: str = "") -> dict:
    kind, ident = detect(text, kind)
    if kind == "vod":
        return await vod_info(ident, oauth)
    return await clip_info(ident, oauth)


def _fmt_length(seconds: int) -> str:
    h, rem = divmod(int(seconds), 3600)
    m, s = divmod(rem, 60)
    return f"{h}h{m:02d}m{s:02d}s" if h else f"{m}m{s:02d}s"


def render_template(template: str, info: dict) -> str:
    created = None
    try:
        created = datetime.fromisoformat(info.get("created", "").replace("Z", "+00:00"))
    except ValueError:
        pass
    values = {
        "title": info.get("title", ""),
        "id": info.get("id", ""),
        "channel": info.get("channel", ""),
        "login": info.get("login", ""),
        "game": info.get("game", ""),
        "date": created.strftime("%Y-%m-%d") if created else "",
        "time": created.strftime("%H-%M-%S") if created else "",
        "length": _fmt_length(info.get("length", 0)),
        "views": str(info.get("views", "")),
    }
    return re.sub(r"\[(\w+)\]", lambda m: str(values.get(m.group(1).lower(), m.group(0))), template)
