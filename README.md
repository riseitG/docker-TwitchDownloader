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
| **Files** | Browse the output folder as a tree (unfold subfolders in place), sort columns, download, delete, create folders, move files and folders by drag & drop. |
| **Settings** | Subfolders, filename templates (`[date]_[channel]_[title]` …), behavior for existing files, OAuth token for sub-only VODs. |
| **Language** | English and German, switchable with the EN/DE button in the sidebar and on the login page. The choice is remembered per browser; the first visit follows the browser language. |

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
| `/config` | `settings.json`, job history, users, `fonts/` for custom fonts (and `temp/` if no `/temp` is mapped) |
| `/temp` (optional) | Download cache. VODs sit here in full size while downloading. Map it to the array to spare the SSD. |

| Variable | Default | |
|---|---|---|
| `PUID` / `PGID` | `99` / `100` | Owner of created files |
| `UMASK` | `000` | |
| `WEB_USERNAME` / `WEB_PASSWORD` | empty | If both are set: login page, required for all pages and the API (see below) |
| `WEB_PORT` | `8080` | Internal port |

> Download cache: VODs are first stored completely in the temp folder and only then written to `/output`. If `/temp` is mapped (template field **Temp/Cache**), it is used automatically; otherwise `/config/temp` (usually on the SSD). To keep the load off the SSD, point **Temp/Cache** at a share without a cache pool or at `/mnt/diskX/...`. **Settings** shows the folder in use and also accepts any other path inside the container.

Custom fonts for chat renders: copy `.ttf`/`.otf` files to `/config/fonts` and restart the container.

## Users

The account from `WEB_USERNAME` / `WEB_PASSWORD` is always **admin** and can only be changed in the Unraid template, so you can never lock yourself out. On the **Benutzer** page the admin can create further accounts:

| Role | Can |
|---|---|
| **Benutzer** (user) | Download VODs/clips/chats, update and render chats, use the queue and the file manager, change their own password |
| **Admin** | Additionally: settings (incl. OAuth token), render defaults, cache, user management |

Users can be disabled, deleted or given a new password at any time; their sessions end immediately. Passwords are stored as salted PBKDF2 hashes in `/config/users.json`. The queue shows who created each job.

## Access from the internet

1. **Always set `WEB_USERNAME` and `WEB_PASSWORD`.** Then every page and the whole API require a login (login page, session cookie). Use a long random password.
2. **Only expose it via HTTPS**, through a reverse proxy (e.g. Nginx Proxy Manager or SWAG) or a Cloudflare Tunnel, never by forwarding port 8080 directly. Without HTTPS the password travels in plain text.
3. Brute-force protection: after 5 failed attempts an IP is locked for 15 minutes, and at most one login attempt per second is checked overall. Failed logins are logged with their IP in the container log.
4. Even simpler and safer, if only you need access: a VPN such as Tailscale or WireGuard instead of opening the site to the internet.

Without a login the sidebar shows "⚠ Kein Login aktiv" and the container log prints a warning.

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
