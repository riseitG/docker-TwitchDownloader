#!/bin/sh
set -e

PUID="${PUID:-99}"
PGID="${PGID:-100}"
umask "${UMASK:-000}"

mkdir -p "$CONFIG_DIR" "$CONFIG_DIR/fonts" "$OUTPUT_DIR" /tmp/.net /usr/local/share/fonts

# Custom fonts for chat rendering: drop .ttf/.otf files into /config/fonts
ln -sfn "$CONFIG_DIR/fonts" /usr/local/share/fonts/custom
fc-cache -f >/dev/null 2>&1 || true

echo "TwitchDownloaderCLI $(cat /app/TD_VERSION 2>/dev/null || echo unknown) | web build $(cat /app/BUILD_REVISION 2>/dev/null || echo dev)"

run_app() {
  exec "$@" python3 -m uvicorn main:app \
    --app-dir /app/web \
    --host 0.0.0.0 \
    --port "${WEB_PORT:-8080}" \
    --proxy-headers \
    --forwarded-allow-ips='*' \
    --no-access-log
}

if [ "$(id -u)" = "0" ]; then
  chown "$PUID:$PGID" "$CONFIG_DIR" "$CONFIG_DIR/fonts" /tmp/.net 2>/dev/null || true
  find "$CONFIG_DIR" -maxdepth 1 -type f -name '*.json' -exec chown "$PUID:$PGID" {} + 2>/dev/null || true
  [ -d "$CONFIG_DIR/temp" ] && chown "$PUID:$PGID" "$CONFIG_DIR/temp" 2>/dev/null || true
  # optional temp/cache volume (e.g. on the array instead of the SSD); top level only
  if [ -d "${TEMP_DIR:-/temp}" ] && ! setpriv --reuid="$PUID" --regid="$PGID" --clear-groups test -w "${TEMP_DIR:-/temp}"; then
    echo "${TEMP_DIR:-/temp} ist für UID $PUID nicht beschreibbar, setze Besitzer auf $PUID:$PGID"
    chown "$PUID:$PGID" "${TEMP_DIR:-/temp}" || echo "WARNUNG: Konnte Besitzer von ${TEMP_DIR:-/temp} nicht ändern"
  fi
  # The download folder must be writable for the app user; fix only its top level, never recursively.
  if ! setpriv --reuid="$PUID" --regid="$PGID" --clear-groups test -w "$OUTPUT_DIR"; then
    echo "$OUTPUT_DIR ist für UID $PUID nicht beschreibbar, setze Besitzer auf $PUID:$PGID"
    chown "$PUID:$PGID" "$OUTPUT_DIR" || echo "WARNUNG: Konnte Besitzer von $OUTPUT_DIR nicht ändern"
  fi
  echo "Running as UID $PUID / GID $PGID"
  run_app setpriv --reuid="$PUID" --regid="$PGID" --clear-groups env HOME="$CONFIG_DIR"
else
  run_app env HOME="$CONFIG_DIR"
fi
