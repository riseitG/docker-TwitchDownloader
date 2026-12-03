# syntax=docker/dockerfile:1
FROM python:3.12-slim-bookworm

# Upstream TwitchDownloader release tag (e.g. 1.56.6). "latest" resolves it at build time.
ARG TD_VERSION=latest
ARG TARGETARCH
ARG BUILD_REVISION=dev

LABEL org.opencontainers.image.title="TwitchDownloader Web" \
      org.opencontainers.image.description="TwitchDownloaderCLI with a web interface, built for Unraid" \
      org.opencontainers.image.source="https://github.com/riseitG/docker-TwitchDownloader" \
      org.opencontainers.image.licenses="MIT"

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PUID=99 \
    PGID=100 \
    UMASK=000 \
    WEB_PORT=8080 \
    OUTPUT_DIR=/output \
    CONFIG_DIR=/config \
    TEMP_DIR=/temp \
    TD_CLI=/app/bin/TwitchDownloaderCLI \
    DOTNET_BUNDLE_EXTRACT_BASE_DIR=/tmp/.net \
    DOTNET_CLI_TELEMETRY_OPTOUT=1

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ca-certificates curl unzip tini ffmpeg \
      libicu72 libfontconfig1 fontconfig fonts-dejavu-core fonts-liberation2 \
 && rm -rf /var/lib/apt/lists/*

RUN set -eux; \
    if [ -z "$TD_VERSION" ] || [ "$TD_VERSION" = "latest" ]; then \
      TD_VERSION="$(curl -fsSL https://api.github.com/repos/lay295/TwitchDownloader/releases/latest \
        | python3 -c 'import sys,json; print(json.load(sys.stdin)["tag_name"])')"; \
    fi; \
    case "${TARGETARCH:-amd64}" in \
      amd64) asset="Linux-x64" ;; \
      arm64) asset="LinuxArm64" ;; \
      arm)   asset="LinuxArm" ;; \
      *) echo "Unsupported architecture: $TARGETARCH" >&2; exit 1 ;; \
    esac; \
    curl -fsSL -o /tmp/td.zip \
      "https://github.com/lay295/TwitchDownloader/releases/download/${TD_VERSION}/TwitchDownloaderCLI-${TD_VERSION}-${asset}.zip"; \
    mkdir -p /app/bin; \
    unzip -o /tmp/td.zip -d /app/bin; \
    rm /tmp/td.zip; \
    chmod +x /app/bin/TwitchDownloaderCLI; \
    echo "$TD_VERSION" > /app/TD_VERSION; \
    echo "$BUILD_REVISION" > /app/BUILD_REVISION

COPY app/requirements.txt /app/web/requirements.txt
RUN pip install --no-cache-dir -r /app/web/requirements.txt

COPY app /app/web
COPY docker/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

EXPOSE 8080
VOLUME ["/config", "/output"]

HEALTHCHECK --interval=60s --timeout=10s --start-period=20s --retries=3 \
  CMD python3 -c "import os,urllib.request; urllib.request.urlopen('http://127.0.0.1:%s/api/health' % os.environ.get('WEB_PORT','8080'), timeout=5)" || exit 1

ENTRYPOINT ["/usr/bin/tini", "--", "/entrypoint.sh"]
