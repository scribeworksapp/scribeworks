# ScribeWorks

ScribeWorks is open source under the MIT licence, so you can deploy it on your own infrastructure. The user guide is at https://docs.scribeworks.app/.

## Stack

The server is ASP.NET Core (.NET 10) with a React SPA (Vite, TypeScript and Tailwind in `src/ScribeWorks.Client`). Both ship in one container, which every push to `main` publishes to GHCR. The phone app is Expo, in `src/ScribeWorks.Mobile`, and EAS builds it ([docs/mobile-release.md](docs/mobile-release.md)).

Data lives in SQLite through EF Core by default, or in PostgreSQL when `SCRIBEWORKS_DB_CONNECTION` is set ([docs/database.md](docs/database.md)). Uploaded audio sits in a folder by default, or in an S3-compatible bucket when `SCRIBEWORKS_BLOB_S3_CONNECTION` is set ([docs/storage.md](docs/storage.md)). Migrations are committed, and the server applies them on startup.

## Run locally

Run two processes side by side. The Vite dev server proxies `/api` and `/hubs` to Kestrel, so the browser only talks to the Vite origin and you don't need to set up CORS.

```bash
dotnet run --project src/ScribeWorks.WebApi   # Kestrel on :5029, settings from appsettings.Development.json
cd src && pnpm install && cd ScribeWorks.Client && pnpm run dev   # Vite with HMR on :3000, proxies /api -> :5029
```

Open http://localhost:3000. Nobody can sign in until you set up Google sign-in or an identity proxy (see Configuration below), so `/api` answers 401 until then.

Tests:

```bash
dotnet test src/ScribeWorks.slnx                 # backend integration tests
cd src/ScribeWorks.Client && pnpm test           # frontend unit tests (also: lint, format:check, build)
```

The multi-instance live-updates tests need a Redis and are skipped without one. To run them, start one with `docker run -d --rm -p 6379:6379 redis:7` and set `SCRIBEWORKS_TEST_REDIS_URL=localhost:6379`.

The Postgres tests need a PostgreSQL database and are skipped without one. Set `SCRIBEWORKS_TEST_POSTGRES` to its Npgsql connection string to run them.

The speaker engine's tests need `ffmpeg` on the PATH and the speaker models. Fetch the models with `src/tools/fetch-speaker-models.sh ./models` and set `SCRIBEWORKS_MODELS_PATH` to that folder. Without them those tests show as Ignored, with the reason; set `SCRIBEWORKS_REQUIRE_ENGINE=1` (CI does) to make a missing one a failure.

`pnpm run build` compiles the SPA straight into `src/ScribeWorks.WebApi/wwwroot` (gitignored), and the API serves it from there in production. The Docker image is wired the same way.

## Configuration

| Variable | What |
|---|---|
| `SCRIBEWORKS_ADMIN_EMAIL` | The first admin: this email becomes an approved admin when it first signs in, only while no admin exists. It works even on an invite-only server. Everyone else follows the sign-up rules below: with Google they wait for an admin to approve them unless an invite or an allowed domain lets them in, and behind a proxy they are approved on first visit unless `SCRIBEWORKS_AUTH_PROXY_REQUIRE_APPROVAL` is `true`. Unset means nobody is admin |
| `SCRIBEWORKS_GOOGLE_CLIENT_ID`, `SCRIBEWORKS_GOOGLE_CLIENT_SECRET` | Google OAuth client for sign-in (redirect URI `<server>/api/auth/google/callback`). With neither Google nor a proxy header set, the sign-in page says sign-in isn't configured and nobody can sign in. Can't be set together with a proxy header |
| `SCRIBEWORKS_TEST_USER_EMAIL`, `SCRIBEWORKS_TEST_USER_PASSWORD` | The app-store review account: with both set, this one email can sign in with this password (the sign-in page shows **Sign in with email**), so Apple and Google reviewers can get in without a Google account. At startup the server creates the person as an approved member named "App Review", or approves them if they are waiting. Rejecting them in Settings › People turns the password off. It is never an admin, tries are limited to 10 a minute per address, and it is off behind an identity proxy. With only one set, the server logs a warning and leaves it off. Unset by default. See [docs/people.md](docs/people.md#the-app-store-review-account) |
| `ASPNETCORE_FORWARDEDHEADERS_ENABLED` | Set to `true` for Google sign-in behind a proxy that ends TLS. ScribeWorks builds Google's redirect URI from the request it receives, and it only trusts `X-Forwarded-For` (through `SCRIBEWORKS_TRUSTED_PROXIES`), so without this the URI starts with `http://` and Google refuses it. It is an ASP.NET Core setting, not a ScribeWorks one, and it makes ASP.NET Core also honour `X-Forwarded-Proto` and `X-Forwarded-For` from any sender, so use it only when the proxy is the one way in. Not needed behind an identity proxy |
| `SCRIBEWORKS_SIGNUP_ENABLED` | Google sign-in only. `false` makes the server invite only: someone new who isn't invited, from an allowed domain or the first admin is turned away. Unset, or any other value (a typo such as `no` included), means new people wait for approval. Admins can also change this in Settings › People, or on the phone. A variable that is set wins over what an admin saved and locks that part ("Set by the server's environment"). See [docs/people.md](docs/people.md) |
| `SCRIBEWORKS_ALLOWED_DOMAINS` | Google sign-in only. Comma-separated email domains, such as `example.com, example.org`, whose people are approved the first time they sign in, with no wait and no invite. Write the domain without the `@`. A subdomain has to be listed itself. Unset means none. Admins can add domains in the app too, and a set variable locks the list the same way. See [docs/people.md](docs/people.md) |
| `SCRIBEWORKS_AUTH_PROXY_TOKEN_HEADER` | Sign in through an identity proxy, token mode (recommended): the header holding the proxy's signed JWT. Unset by default. Not with the email header or Google. See [docs/identity-proxy.md](docs/identity-proxy.md) |
| `SCRIBEWORKS_AUTH_PROXY_TOKEN_ISSUER` | Required with the token header: the token's issuer, an `https` URL (`http` to loopback only) |
| `SCRIBEWORKS_AUTH_PROXY_TOKEN_JWKS_URL` | Where to fetch the signing keys. Unset means the issuer's `/.well-known/openid-configuration` |
| `SCRIBEWORKS_AUTH_PROXY_TOKEN_AUDIENCE` | When set, the token's `aud` must contain it. Unset by default |
| `SCRIBEWORKS_AUTH_PROXY_EMAIL_CLAIM`, `SCRIBEWORKS_AUTH_PROXY_NAME_CLAIM` | Token claims for the email and display name, default `email` and `name` |
| `SCRIBEWORKS_AUTH_PROXY_EMAIL_HEADER` | Header mode: the header holding the person's email, trusted only from loopback or `SCRIBEWORKS_TRUSTED_PROXIES`. Unset by default |
| `SCRIBEWORKS_AUTH_PROXY_NAME_HEADER` | Header mode: an optional header with the display name. Unset by default |
| `SCRIBEWORKS_AUTH_PROXY_SIGN_OUT_URL` | Where Sign out goes after it ends the ScribeWorks session: a `/path` or an absolute http(s) URL. Unset means no Sign out |
| `SCRIBEWORKS_AUTH_PROXY_NAME` | What people see the proxy called. Default `Company sign-in` |
| `SCRIBEWORKS_AUTH_PROXY_REQUIRE_APPROVAL` | `true` makes new proxy people wait for approval. Default `false`, which approves them on their first visit |
| `SCRIBEWORKS_TRUSTED_PROXIES` | Comma-separated CIDRs or addresses of the proxies in front: they may send the header-mode email header, and their `X-Forwarded-For` is honoured for the client address. Unset by default, which trusts none |
| `SCRIBEWORKS_ENTRA_PROXY_TENANT_ID`, `SCRIBEWORKS_ENTRA_PROXY_CLIENT_ID`, `SCRIBEWORKS_ENTRA_PROXY_SCOPE` | When the server sits behind Microsoft Entra application proxy: the tenant, the phone's public client registration and the scope the phone asks for, so the phone can sign in through the proxy. See [docs/identity-proxy.md](docs/identity-proxy.md) |
| `SCRIBEWORKS_MODELS_PATH` | Folder with the two speaker models (`segmentation.onnx`, `embedding.onnx`), default `/app/models`, where the Docker image already has them. From source, fetch them with `src/tools/fetch-speaker-models.sh <folder>`. Finding speakers also needs `ffmpeg` on the PATH (in the image already). Memory, measured in the image on a recording of two voices: peak about 360 MiB for 10 minutes, 530 MiB for 30 and 810 MiB for 60, so about 9 MiB for each extra minute (arm64 is within 5%). Give the container 1 GB for recordings up to an hour and 2 GB up to two. At the 240-minute default, expect about 2.5 GB (extrapolated, not measured). The peak is the container's own figure and includes file cache, which the kernel frees under pressure. The finder reads one recording at a time |
| `SCRIBEWORKS_SPEAKERS_MAX_MINUTES` | The longest recording, in minutes, that the speaker finder reads. Default `240`. A longer recording gets no speakers. The decoded audio alone takes about 1 GB at the default; see `SCRIBEWORKS_MODELS_PATH` for the measured total. Anything that isn't a whole number above 0 falls back to the default. Read from the process environment, so set it there and not in `appsettings` |
| `SCRIBEWORKS_DB_PATH` | SQLite file, default `/data/scribe-works.db` |
| `SCRIBEWORKS_VOICE_KEYS_DIR` | Folder for the keys that encrypt voice prints, ideally a mounted volume. Needed on Postgres before an admin can turn voice profiles on. On SQLite it defaults to a folder beside the database. See [docs/voice-profiles.md](docs/voice-profiles.md) |
| `SCRIBEWORKS_BLOB_PATH` | Folder for uploaded audio, default `/data/blobs`. Keep it on the same named volume as the database, not on a NAS path |
| `SCRIBEWORKS_SEQ_URL`, `SCRIBEWORKS_SEQ_API_KEY` | When set, logs go to Seq as well as the console |
| `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_PROTOCOL`, `OTEL_SERVICE_NAME`, `OTEL_LOGS_EXPORTER`, `OTEL_METRICS_EXPORTER` | When `OTEL_EXPORTER_OTLP_ENDPOINT` is set, logs and the ASP.NET Core and runtime metrics are sent with the OTLP exporter. `OTEL_EXPORTER_OTLP_PROTOCOL` is `http/protobuf` or `grpc`. `OTEL_SERVICE_NAME` is the service name on that telemetry. `OTEL_LOGS_EXPORTER` and `OTEL_METRICS_EXPORTER` default to `otlp`; set either to `none` to skip that signal. With the endpoint unset, nothing is exported, so a local run does not open a connection to a collector. Tracing is not exported |
| `SCRIBEWORKS_LLM_BASE_URL`, `SCRIBEWORKS_LLM_API_KEY`, `SCRIBEWORKS_LLM_MODEL`, `SCRIBEWORKS_LLM_CONTEXT_TOKENS`, `SCRIBEWORKS_LLM_TIMEOUT_SECONDS` | An OpenAI-compatible endpoint (base URL ending in `/v1` or the like), an optional API key, the model name, its context window in tokens (default `8192`), and how many seconds to wait for one answer (10 to 3600, default `120`; raise it for a slow local model). When the base URL is set, Settings › AI shows a locked Custom provider "From environment" and uses its model as the locked Default. Unset means an admin adds providers in Settings › AI. A context window that isn't a whole number of at least 1, or a timeout outside 10 to 3600, is ignored. See [docs/ai-models.md](docs/ai-models.md) |
| `SCRIBEWORKS_PUBLIC_URL` | The address people and phones reach the server at, such as `https://scribe.example.com`. It is also the address in invite links, recording share links and the MCP address agents are given. Open the web app at exactly this origin, or at one listed in `SCRIBEWORKS_EXTRA_PUBLIC_URLS`: live updates refuse (403) a browser on any other, so set it behind a TLS proxy or when people use another host name ([docs/live-updates.md](docs/live-updates.md)) |
| `SCRIBEWORKS_EXTRA_PUBLIC_URLS` | Comma-separated absolute http(s) origins that are this same server, such as a second ingress hostname. When the request's host matches one, the phone's sign-in issuer is that origin instead of `SCRIBEWORKS_PUBLIC_URL`, and live updates accept a browser on it. The request's scheme is not used, and `X-Forwarded-Host` is not read. An entry that isn't an absolute http(s) URL stops startup. Unset means only `SCRIBEWORKS_PUBLIC_URL` |
| `SCRIBEWORKS_REDIS_URL` | Redis for the event queue and the live-updates backplane, when more than one instance runs. Unset is in-memory, one instance only. With it set, the event queue and webhook retries live in Redis too; see [docs/webhooks.md](docs/webhooks.md) |
| `SCRIBEWORKS_DB_CONNECTION` | An Npgsql connection string. Set, the app uses Postgres for the database and keeps its sign-in keys in it. Unset, SQLite at `SCRIBEWORKS_DB_PATH` as today. See [docs/database.md](docs/database.md) |
| `SCRIBEWORKS_BLOB_S3_CONNECTION` | Semicolon-separated key=value pairs for an S3-compatible audio store. Keys are case-insensitive; `bucket` is required; `serviceUrl`, `region`, `accessKey`, `secretKey`, optional `prefix`; `forcePathStyle` and `anonymous` are true or false. Unset, the folder at `SCRIBEWORKS_BLOB_PATH` as today. See [docs/storage.md](docs/storage.md) |
| `SCRIBEWORKS_MCP_GATEWAY_EMAIL_HEADER` | When set, names the request header whose value must be exactly one usable email address on a request whose path is exactly `/mcp`; the agent bearer is not needed. Unset or blank, agents authenticate with OAuth as today. See [docs/mcp.md](docs/mcp.md) |

`GET /health` is anonymous and reports the commit the image was built from.

## Clean-up and vocabulary

After an upload, ScribeWorks can tidy the transcript with the model an admin picks for clean-up in Settings › AI: punctuation, paragraphs,
fewer fillers, and your own words spelt the way you want them. The raw transcript stays as it was, and each recording
switches between Clean, Changes and Raw. Clean-up sends the AI model the transcript's text and your vocabulary, never audio.
It does nothing until an AI model is set up. Vocabulary is a personal list plus a server list that admins edit, and both
import and export as CSV. [docs/cleanup.md](docs/cleanup.md) covers what is sent, the modes, the CSV format and what the
phone does with the list.

## Summaries

Each recording can get a summary: an overview, then sections such as key points, decisions and action items, written from
the transcript by an AI model. ScribeWorks sends the model the title, the language, the timestamps and the transcript text,
never audio. An admin adds providers under Settings › AI (OpenRouter, a local server or any OpenAI-compatible endpoint),
picks a model and an optional fallback for each task, and sees tokens and cost. A task on a local model never falls back
to a cloud one. Everyone else gets a read-only view. With no model set, no summaries are written and nothing else
breaks. [docs/ai-models.md](docs/ai-models.md) covers providers, fallbacks and cost, and
[docs/summaries.md](docs/summaries.md) covers running a local model with llama.cpp, the admin settings and the templates.

## Agents (MCP)

AI assistants such as Claude, Cursor and ChatGPT can search and read a person's own recordings, and rename them, through
an MCP server at `<server>/mcp`. Each person connects an agent by signing in and pressing Allow, and can revoke it in
Settings › Agents. An admin can switch agent access off for the whole server. [docs/mcp.md](docs/mcp.md) covers the
connection, the tools and what an agent can and can't do.

## Phone app

The phone app records, transcribes on the phone and uploads to your server. After the first sign-in it opens a setup
wizard, and Settings is grouped and searchable. It can find the speakers in a recording on the phone and, if the admin turns
voice profiles on, put your own name on your own voice. A few features work while the phone is locked or from a watch:

- [docs/setup-and-settings.md](docs/setup-and-settings.md): first-run setup, the "Finish setting up" card and the Settings groups.
- [docs/speakers-on-phone.md](docs/speakers-on-phone.md): finding speakers on the phone, and what leaves it.
- [docs/voice-profiles.md](docs/voice-profiles.md): voice profiles, for whoever runs the server.
- [docs/lock-screen-card.md](docs/lock-screen-card.md): the card on the lock screen while a recording runs.
- [docs/lock-screen-start.md](docs/lock-screen-start.md): start a recording without unlocking, from a tile, a control or a hardware button.
- [docs/locked-sync.md](docs/locked-sync.md): transcribe and upload after Stop while the phone is locked.
- [docs/watch-remote.md](docs/watch-remote.md): see, pause, bookmark and stop a recording from a watch.
- [docs/speech-models.md](docs/speech-models.md): which languages the phone can record in, how it picks and uses a speech model, who made each model, and its licence.

## Sign-up and sharing

With Google sign-in, an admin chooses how new people get in, in Settings › People on the web or on the phone (a variable that is set locks that part): wait for approval (the default), join by invite only, or
skip the wait when their email is on an allowed domain. Admins invite people by email, give them the member or admin role,
and approve or turn off accounts in Settings › People. Anyone can share a recording they own with named people, or with
anyone signed in to the server who has the link. [docs/people.md](docs/people.md) covers the modes, invites, roles and
sharing. Behind an identity proxy the proxy decides who gets in; see [docs/identity-proxy.md](docs/identity-proxy.md).

## Component tests (Playwright)

```bash
cd src/ScribeWorks.Client && pnpm run test-ct   # functional assertions; screenshots may false-fail locally
```

Screenshot assertions (`toHaveScreenshot()`) will likely fail on your machine even when the code hasn't changed, because your fonts don't match the ones in the container that generated the baselines. To update a baseline after you change a component, regenerate it inside the image CI uses:

```bash
cd src
docker run --rm -v "$PWD":/work -w /work mcr.microsoft.com/playwright:v1.62.0-resolute \
  bash -c "corepack enable && pnpm install --frozen-lockfile --filter scribe-works-client... && cd ScribeWorks.Client && pnpm exec playwright test -c playwright-ct.config.ts --update-snapshots=all"
```

## Deploy

`docker-publish.yml` pushes `ghcr.io/<owner>/<repo>:latest` and `:<sha>` on every push to `main`. `src/docker-compose.yml` shows how to run it.
Keep the database on a named volume at `/data`, never on a bind mount to a NAS path.
Behind a reverse proxy, live updates need WebSocket upgrades, unbuffered `/hubs` responses and the right `SCRIBEWORKS_PUBLIC_URL`; [docs/live-updates.md](docs/live-updates.md) covers the setup.

Running behind an identity proxy (oauth2-proxy, Cloudflare Access, Pomerium), phone included, is covered in [docs/identity-proxy.md](docs/identity-proxy.md).

Webhooks (personal and server, signed deliveries, retries, the delivery log) are covered in [docs/webhooks.md](docs/webhooks.md).
