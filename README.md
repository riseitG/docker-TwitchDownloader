# TwitchDownloader Web (Docker / Unraid)

**English** | [Deutsch](README.de.md)

Docker image with the official **[TwitchDownloaderCLI](https://github.com/lay295/TwitchDownloader)** for Linux and a web interface modeled on the Windows GUI.

`ghcr.io/riseitg/docker-twitchdownloader:latest` (amd64 and arm64)

## Features

| Area | What it does |
|---|---|
| **VOD** | Fetch info (thumbnail, title, channel, length), choose quality (including audio only), trim start/end, threads, bandwidth. Optionally download and render the chat along with it. Batch download of multiple URLs. |
| **Clip** | Info, quality, metadata. Optionally with chat. Batch download. |
| **Chat** | Download as JSON, HTML or TXT. Embed emotes (Twitch, BTTV, FFZ, 7TV), trim, gzip. Optionally render automatically. |
| **Chat Updater** | Fetch missing emotes/badges, trim, convert to HTML/TXT. |
| **Chat Render** | All CLI options: size, font, colors, badges, filters, scaling. Codecs H.264, H.265, VP8/VP9 and ProRes/RLE (with transparency). Settings can be saved as defaults. |
| **Queue** | Live progress, cancel, retry, log and command line per job. Concurrency limits per type. |
| **Files** | Browse, download and delete files in the output folder. |
| **Settings** | Subfolders, filename templates (`[date]_[channel]_[title]` …), behavior for existing files, OAuth token for sub-only VODs. |

## Installation on Unraid

### Option A: Install the template (recommended)

Current Unraid versions no longer have the "Template Repositories" field, so the template file is copied onto the flash drive once:

1. Open the Unraid **Terminal** (`>_` icon, top right) and run:

   ```bash
   wget -O /boot/config/plugins/dockerMan/templates-user/my-TwitchDownloader.xml \
     https://raw.githubusercontent.com/riseitG/docker-TwitchDownloader/main/unraid/twitchdownloader.xml
   ```

2. **Docker** → **Add Container** → in the **Template** dropdown, under *User templates*, select **TwitchDownloader**.
3. Check the paths (`/output` = downloads, `/config` = AppData) → **Apply**.
4. Open the WebUI via the container icon (default: `http://<unraid-ip>:8080`).

The template only needs to be installed once. Later image updates show up in Unraid as "Update ready" on their own.

### Option B: Manual
**Add Container** → repository `ghcr.io/riseitg/docker-twitchdownloader:latest`, port `8080`, create paths `/output` and `/config`.

### Volumes and variables

| Target | Purpose |
|---|---|
| `/output` | Downloads. Subfolders `vods/`, `clips/`, `chats/`, `renders/` and `uploads/` (configurable) |
| `/config` | `settings.json`, job history, `temp/` (download cache), `fonts/` for custom fonts |

| Variable | Default | |
|---|---|---|
| `PUID` / `PGID` | `99` / `100` | Owner of created files |
| `UMASK` | `000` | |
| `WEB_USERNAME` / `WEB_PASSWORD` | empty | If both are set: login via HTTP Basic Auth |
| `WEB_PORT` | `8080` | Internal port |

> Tip: Large VODs are cached in `/config/temp` first. If AppData lives on a small cache pool, choose a temp folder under `/output/.temp` in **Settings**.

Custom fonts for chat renders: copy `.ttf`/`.otf` files to `/config/fonts` and restart the container.

## Automatic updates

The GitHub Action [`.github/workflows/build.yml`](.github/workflows/build.yml)

1. checks the latest release of `lay295/TwitchDownloader` **every 4 hours**,
2. when there is a new version, builds the image (amd64 + arm64), runs a quick test and publishes it as `:latest` and `:<version>`,
3. records the built version in [`UPSTREAM_VERSION`](UPSTREAM_VERSION).

Unraid then detects a new digest for the `:latest` tag and shows **"Update ready"** on the container (or updates automatically with the *CA Auto Update Applications* plugin). Changes to this repo (`main`) also produce a new image.

Trigger manually: GitHub → **Actions** → *Build & Publish* → **Run workflow**.

Pin a specific CLI version: use the repository `ghcr.io/riseitg/docker-twitchdownloader:1.56.6`.

### One-time setup after the first push
1. Under **Actions**, check that the first run is green.
2. GitHub → profile → **Packages** → `docker-twitchdownloader` → **Package settings** → *Change visibility* → **Public**. Otherwise Unraid cannot pull the image without logging in.
3. Note: GitHub pauses scheduled workflows after 60 days without activity in the repo. The automatic version commits normally keep the repo active. If it does get paused, re-enable it under *Actions*.

## Building locally

```bash
docker build -t twitchdownloader-web .                       # latest upstream version
docker build --build-arg TD_VERSION=1.56.6 -t twitchdownloader-web .
docker compose up -d
```

## Structure

```
Dockerfile               Debian slim + ffmpeg + TwitchDownloaderCLI (from the official release)
docker/entrypoint.sh     PUID/PGID, fonts, starts uvicorn
app/main.py              FastAPI: REST API + static web interface
app/jobs.py              Queue, runs the CLI, parses progress
app/cli.py               allowed CLI options per mode → arguments
app/twitch.py            Metadata (title, thumbnail, qualities) via the Twitch GQL API
app/static/              Web interface (HTML/CSS/JS, no build step)
unraid/                  Unraid template + icon
```

All downloads and renders are always done by `TwitchDownloaderCLI`. The web interface only assembles the command line, which is shown for every job under **Log**.

## License / Credits

TwitchDownloader © lay295 and contributors ([MIT](https://github.com/lay295/TwitchDownloader/blob/master/LICENSE.txt)). This project is an unofficial Docker wrapper.
