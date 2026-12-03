# TwitchDownloader Web (Docker / Unraid)

[English](README.md) | **Deutsch**

Docker-Image mit dem offiziellen **[TwitchDownloaderCLI](https://github.com/lay295/TwitchDownloader)** für Linux und einer Weboberfläche, die sich am Windows-GUI orientiert.

`ghcr.io/riseitg/docker-twitchdownloader:latest` (amd64 und arm64)

## Funktionen

| Bereich | Was geht |
|---|---|
| **VOD** | Info abrufen (Vorschaubild, Titel, Kanal, Länge), Qualität wählen (auch nur Audio), Start/Ende kürzen, Threads, Bandbreite. Optional den Chat direkt mitladen und rendern. Sammel-Download mehrerer URLs. |
| **Clip** | Info, Qualität, Metadaten. Optional mit Chat. Sammel-Download. |
| **Chat** | Download als JSON, HTML oder TXT. Emotes einbetten (Twitch, BTTV, FFZ, 7TV), kürzen, gzip. Optional automatisch rendern. |
| **Chat-Updater** | Fehlende Emotes/Badges nachladen, kürzen, in HTML/TXT umwandeln. |
| **Chat-Render** | Alle CLI-Optionen: Größe, Schrift, Farben, Badges, Filter, Skalierung. Codecs H.264, H.265, VP8/VP9 und ProRes/RLE (mit Transparenz). Einstellungen lassen sich als Standard speichern. |
| **Warteschlange** | Fortschritt live, Abbrechen, Wiederholen, Log und Befehlszeile je Auftrag. Parallel-Limits pro Typ. |
| **Dateien** | Ausgabeordner als Baum (Unterordner direkt aufklappen), Spalten sortieren, herunterladen, löschen, Ordner anlegen, Dateien und Ordner per Drag & Drop verschieben. |
| **Einstellungen** | Unterordner, Dateinamen-Vorlagen (`[date]_[channel]_[title]` …), Verhalten bei vorhandenen Dateien, OAuth-Token für Sub-Only-VODs. |
| **Sprache** | Englisch und Deutsch, umschaltbar über den EN/DE-Knopf in der Seitenleiste und auf der Login-Seite. Die Wahl wird pro Browser gespeichert; beim ersten Besuch gilt die Browsersprache. |

## Installation auf Unraid

### Variante A: Template installieren (empfohlen)

Aktuelle Unraid-Versionen haben das Feld „Template Repositories“ nicht mehr. Die Template-Datei wird deshalb einmalig auf den USB-Stick kopiert:

1. In Unraid oben rechts das **Terminal** öffnen (Symbol `>_`) und ausführen:

   ```bash
   wget -O /boot/config/plugins/dockerMan/templates-user/my-TwitchDownloader.xml \
     https://raw.githubusercontent.com/riseitG/docker-TwitchDownloader/main/unraid/twitchdownloader.xml
   ```

2. **Docker** → **Add Container** → oben im Feld **Template** unter *User templates* **TwitchDownloader** wählen.
3. Pfade prüfen (`/output` = Downloads, `/config` = AppData) → **Apply**.
4. WebUI über das Container-Icon öffnen (Standard: `http://<unraid-ip>:8080`).

### Variante B: Manuell
**Add Container** → Repository `ghcr.io/riseitg/docker-twitchdownloader:latest`, Port `8080`, Pfade `/output` und `/config` anlegen.

### Volumes und Variablen

| Ziel | Zweck |
|---|---|
| `/output` | Downloads. Unterordner `vods/`, `clips/`, `chats/`, `renders/` und `uploads/` (änderbar) |
| `/config` | `settings.json`, Auftragsverlauf, Benutzer, `fonts/` für eigene Schriftarten (und `temp/`, wenn kein `/temp` gemappt ist) |
| `/temp` (optional) | Download-Cache. VODs liegen hier während des Downloads in voller Größe. Aufs Array legen, um die SSD zu schonen. |

| Variable | Standard | |
|---|---|---|
| `PUID` / `PGID` | `99` / `100` | Besitzer der erzeugten Dateien |
| `UMASK` | `000` | |
| `WEB_USERNAME` / `WEB_PASSWORD` | leer | Wenn beide gesetzt sind: Login-Seite, nötig für alle Seiten und die API (siehe unten) |
| `WEB_PORT` | `8080` | interner Port |

> Download-Cache: VODs landen erst komplett im Temp-Ordner und werden danach nach `/output` geschrieben. Ist `/temp` gemappt (Template-Feld **Temp/Cache**), wird es automatisch genutzt, sonst `/config/temp` (meist auf der SSD). Um die SSD zu schonen, **Temp/Cache** auf einen Share ohne Cache-Pool oder auf `/mnt/diskX/...` legen. In den **Einstellungen** steht, welcher Ordner gerade verwendet wird; dort lässt sich auch jeder andere Pfad im Container eintragen.

Eigene Schriftarten für Chat-Renders: `.ttf`/`.otf` nach `/config/fonts` kopieren und den Container neu starten.

## Benutzer

Das Konto aus `WEB_USERNAME` / `WEB_PASSWORD` ist immer **Admin** und lässt sich nur im Unraid-Template ändern, so kann man sich nie aussperren. Auf der Seite **Benutzer** legt der Admin weitere Konten an:

| Rolle | Darf |
|---|---|
| **Benutzer** | VODs/Clips/Chats laden, Chats aktualisieren und rendern, Warteschlange und Dateimanager nutzen, eigenes Passwort ändern |
| **Admin** | Zusätzlich: Einstellungen (inkl. OAuth-Token), Render-Standard, Cache, Benutzerverwaltung |

Benutzer lassen sich jederzeit deaktivieren, löschen oder mit neuem Passwort versehen, ihre Sitzungen enden dann sofort. Passwörter liegen als gesalzene PBKDF2-Hashes in `/config/users.json`. In der Warteschlange steht, wer einen Auftrag angelegt hat.

## Zugriff aus dem Internet

1. **Immer `WEB_USERNAME` und `WEB_PASSWORD` setzen.** Dann sind alle Seiten und die komplette API nur nach Login erreichbar (Login-Seite, Session-Cookie). Ein langes, zufälliges Passwort verwenden.
2. **Nur über HTTPS freigeben**, über einen Reverse Proxy (z. B. Nginx Proxy Manager oder SWAG) oder einen Cloudflare Tunnel, nie Port 8080 direkt im Router weiterleiten. Ohne HTTPS geht das Passwort im Klartext übers Netz.
3. Schutz gegen Passwort-Raten: Nach 5 Fehlversuchen wird eine IP für 15 Minuten gesperrt, und insgesamt wird höchstens ein Login-Versuch pro Sekunde geprüft. Fehlversuche stehen mit IP im Container-Log.
4. Noch einfacher und sicherer, wenn nur du darauf zugreifen musst: ein VPN wie Tailscale oder WireGuard, statt die Seite ins Internet zu stellen.

Ohne Login zeigt die Seitenleiste „⚠ Kein Login aktiv“ und das Container-Log eine Warnung.

## Automatische Updates

Die GitHub Action [`.github/workflows/build.yml`](.github/workflows/build.yml)

1. prüft **alle 4 Stunden** das neueste Release von `lay295/TwitchDownloader`,
2. baut bei einer neuen Version das Image (amd64 + arm64), testet es kurz und veröffentlicht es als `:latest` und `:<version>`,
3. hält die gebaute Version in [`UPSTREAM_VERSION`](UPSTREAM_VERSION) fest.

Unraid erkennt dann am Tag `:latest` einen neuen Digest und zeigt beim Container **„Update ready“** an (bzw. aktualisiert automatisch mit dem Plugin *CA Auto Update Applications*). Auch Änderungen an diesem Repo (`main`) erzeugen ein neues Image.

Manuell anstoßen: GitHub → **Actions** → *Build & Publish* → **Run workflow**.

Eine bestimmte CLI-Version festnageln: Repository `ghcr.io/riseitg/docker-twitchdownloader:1.56.6` verwenden.

### Einmalige Einrichtung nach dem ersten Push
1. Unter **Actions** prüfen, dass der erste Lauf grün ist.
2. GitHub → Profil → **Packages** → `docker-twitchdownloader` → **Package settings** → *Change visibility* → **Public**. Sonst kann Unraid das Image nicht ohne Login laden.
3. Hinweis: GitHub pausiert zeitgesteuerte Workflows nach 60 Tagen ohne Aktivität im Repo. Die automatischen Versions-Commits halten das Repo normalerweise aktiv. Falls doch einmal pausiert, unter *Actions* wieder aktivieren.

## Lokal bauen

```bash
docker build -t twitchdownloader-web .                       # neueste Upstream-Version
docker build --build-arg TD_VERSION=1.56.6 -t twitchdownloader-web .
docker compose up -d
```

## Aufbau

```
Dockerfile               Debian slim + ffmpeg + TwitchDownloaderCLI (aus dem offiziellen Release)
docker/entrypoint.sh     PUID/PGID, Schriftarten, Start von uvicorn
app/main.py              FastAPI: REST-API + statische Weboberfläche
app/jobs.py              Warteschlange, startet die CLI, liest den Fortschritt aus
app/cli.py               erlaubte CLI-Optionen je Modus → Argumente
app/twitch.py            Metadaten (Titel, Vorschaubild, Qualitäten) über die Twitch-GQL-API
app/static/              Weboberfläche (HTML/CSS/JS, kein Build-Schritt)
unraid/                  Unraid-Template + Icon
```

Die eigentlichen Downloads und Renders macht immer `TwitchDownloaderCLI`. Die Weboberfläche baut nur die Befehlszeile zusammen, die in jedem Auftrag unter **Log** angezeigt wird.

## Lizenz / Credits

TwitchDownloader © lay295 und Mitwirkende ([MIT](https://github.com/lay295/TwitchDownloader/blob/master/LICENSE.txt)). Dieses Projekt ist ein inoffizieller Docker-Wrapper.
