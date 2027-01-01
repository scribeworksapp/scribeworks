# Build context is src/: docker build -t scribe-works src

# Stage 1: build the SPA straight into the API project's wwwroot.
FROM node:22-alpine AS frontend
# pnpm at the version the workspace root's package.json (packageManager) pins, through Node's own corepack.
RUN corepack enable
WORKDIR /source
# The pnpm workspace root (one lockfile for every package in src/), the SPA's manifest and the manifest of the shared
# client package it depends on (@scribeworks/core). The install takes only the SPA and the workspace packages it depends
# on, so another package in the workspace (the app) needs nothing copied here.
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY patches/ patches/
COPY ScribeWorks.Client/package.json ScribeWorks.Client/
COPY ScribeWorks.Core.Client/package.json ScribeWorks.Core.Client/
RUN pnpm install --frozen-lockfile --filter scribe-works-client...
# @scribeworks/core ships TypeScript source with no build step: the SPA's build compiles it.
COPY ScribeWorks.Core.Client/ ScribeWorks.Core.Client/
COPY ScribeWorks.Client/ ScribeWorks.Client/
RUN pnpm --dir ScribeWorks.Client run build

# Stage 2: publish the API with the SPA already inside wwwroot, so the
# published output is the complete app — no copy step in the runtime stage.
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
# Stamped into AssemblyInformationalVersion ("1.0.0+<sha>") so /health names the
# running build. docker-publish.yml passes the commit; a local build says "unknown".
ARG SOURCE_COMMIT=unknown
WORKDIR /source
COPY . .
COPY --from=frontend /source/ScribeWorks.WebApi/wwwroot/ ./ScribeWorks.WebApi/wwwroot/
# Analyzers off here: the root .editorconfig that tunes them is outside this build
# context, and CI already builds every project with them on and warnings as errors.
RUN dotnet publish ScribeWorks.WebApi -c Release -o /app -p:SourceRevisionId=$SOURCE_COMMIT -p:RunAnalyzers=false

# Stage 3: the two models that find speakers, checked against the checksums pinned beside the script. Its own stage so the
# download is cached until the script or the checksums change, and curl and bzip2 stay out of the final image.
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS models
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl ca-certificates bzip2 \
    && rm -rf /var/lib/apt/lists/*
COPY tools/ /tools/
RUN /tools/fetch-speaker-models.sh /models

# Stage 3b: a minimal ffmpeg, built from the pinned source release. Only what the speaker finder runs: the demuxers and
# decoders for the upload types (mp4/m4a, ogg, mp3, wav), a resample to 16 kHz mono and raw 16-bit output. No GPL parts are
# enabled, so the binary is LGPL 2.1 or later (source: the pinned tarball below). Built on the runtime image so it links the
# glibc it runs on. The final stage copies the one binary: apt's ffmpeg pulled in about 400 MB of libraries for it. To add an
# upload type, add its demuxer, parser and decoder here. FFMPEG_VERSION and FFMPEG_SHA256 move together.
# The API accepts uploads by declared type only (audio/mp4, ogg, mpeg, wav), not by codec, so this build keeps every audio
# decoder those containers realistically carry: any PCM or ADPCM in WAV, MP1/MP2/MP3, any AAC flavour, ALAC, Vorbis, Opus,
# FLAC and Speex in Ogg, plus AC-3/E-AC-3, AMR and GSM. Left out: lossy codecs that only live in WMA/RealAudio/DTS files
# (not an accepted type) and every video decoder (the server decodes with -vn). LGPL only: no --enable-gpl or --enable-nonfree.
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS ffmpeg-minimal
ARG FFMPEG_VERSION=8.0.4
ARG FFMPEG_SHA256=4ac09a40b68b0d5328c195b264ed92021d821bfc26dfba80c3be25c47aec2e3a
RUN apt-get update \
    && apt-get install -y --no-install-recommends build-essential nasm curl ca-certificates xz-utils \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /src
RUN curl -fsSL --retry 3 -o ffmpeg.tar.xz "https://ffmpeg.org/releases/ffmpeg-${FFMPEG_VERSION}.tar.xz" \
    && echo "${FFMPEG_SHA256}  ffmpeg.tar.xz" | sha256sum -c --quiet - \
    && tar -xJf ffmpeg.tar.xz --strip-components=1
RUN ./configure --prefix=/out --disable-everything --disable-autodetect --disable-network --disable-doc --disable-debug \
        --disable-ffplay --disable-ffprobe --enable-ffmpeg \
        --enable-protocol=file,pipe \
        --enable-demuxer=mov,ogg,mp3,wav,flac,aac,matroska,ac3,eac3,amr,gsm \
        --enable-parser=aac,aac_latm,mpegaudio,vorbis,opus,flac,ac3,speex,amr,gsm \
        --enable-decoder='aac*,mp1*,mp2*,mp3*,vorbis,opus,flac,alac,speex,ac3*,eac3,amr*,gsm*,pcm_*,adpcm_*' \
        --enable-encoder=pcm_s16le --enable-muxer=pcm_s16le,wav \
        --enable-filter=abuffer,abuffersink,aresample,aformat,anull \
    && make -j"$(nproc)" \
    && install -D ffmpeg /out/bin/ffmpeg \
    && strip /out/bin/ffmpeg

FROM mcr.microsoft.com/dotnet/aspnet:10.0
# curl: the HEALTHCHECK below calls GET /health with it.
# postgresql-client-18: backups of a Postgres database run pg_dump and pg_restore, which must be at least as new as the
# server. It comes from the PostgreSQL project's own apt repository.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl \
    && install -d /usr/share/postgresql-common/pgdg \
    && curl -fsSL --retry 3 -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc https://www.postgresql.org/media/keys/ACCC4CF8.asc \
    && . /etc/os-release \
    && echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt $VERSION_CODENAME-pgdg main" > /etc/apt/sources.list.d/pgdg.list \
    && apt-get update \
    && apt-get install -y --no-install-recommends postgresql-client-18 \
    && rm -rf /var/lib/apt/lists/*
# ffmpeg: decodes uploaded audio to 16 kHz mono for the speaker finder (the minimal build above).
COPY --from=ffmpeg-minimal /out/bin/ffmpeg /usr/local/bin/ffmpeg

WORKDIR /app
COPY --from=build /app .
# Read by the server through SCRIBEWORKS_MODELS_PATH (default /app/models).
COPY --from=models /models /app/models
ENV SCRIBEWORKS_MODELS_PATH=/app/models

# SQLite lives here (SCRIBEWORKS_DB_PATH defaults to /data/scribe-works.db). The compose
# file mounts a named volume on the WSL2 ext4 disk; never bind-mount this onto a
# 9p/SMB/NAS path. Created owned by the non-root app user so a fresh named volume
# inherits that ownership.
RUN mkdir -p /data && chown "$APP_UID" /data
VOLUME /data

USER $APP_UID
ENV ASPNETCORE_HTTP_PORTS=8080
EXPOSE 8080
HEALTHCHECK --interval=60s --timeout=5s --start-period=30s --retries=3 \
    CMD curl -fsS http://127.0.0.1:8080/health || exit 1
ENTRYPOINT ["dotnet", "ScribeWorks.WebApi.dll"]
