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

FROM mcr.microsoft.com/dotnet/aspnet:10.0
# curl: the HEALTHCHECK below calls GET /health with it.
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=build /app .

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
