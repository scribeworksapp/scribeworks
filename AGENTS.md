# AGENTS.md

## Behavioural norms

- **Don't assume.** Don't hide confusion. Surface tradeoffs and ask before guessing.
- **Simplicity first.** Minimum code that solves the problem. Nothing speculative.
- **Surgical changes.** Touch only what you must. Clean up only your own mess.
- **Goal-driven execution.** Define success criteria up front. Loop until verified.

## Project overview

ScribeWorks is open source (MIT) and generic. The repo has no org-specific integrations, branding or registry prefixes, so any company can deploy it on its own infrastructure.

It is an ASP.NET Core (.NET 10) API with a React SPA (Vite + TypeScript) served from the same container, plus an Expo phone app in `src/ScribeWorks.Mobile`.

## Where the plan lives

In the ShipLean project **SCR** (ScribeWorks). Each Feature has an SCR key, and SCR-1 set up this repo.

## Project layout

| Path | What |
|---|---|
| `src/ScribeWorks.slnx` | Solution in XML format. Build and test this, not a `.sln` |
| `src/ScribeWorks.WebApi/Features/<Feature>/` | Entity, service, controller, request and view models, grouped by feature rather than by class type. `Notes` is the template's sample; replace it |
| `src/ScribeWorks.WebApi/Infrastructure/` | Controller base, exception → status mapping, `Identity/` (auth schemes, the `SignedIn`/`Approved`/`Admin` policies; the default policy is `Approved`) |
| `src/ScribeWorks.WebApi/Data/` | `AppDbContext` |
| `src/ScribeWorks.WebApi/Migrations/` | EF Core migrations (committed; applied on startup) |
| `src/ScribeWorks.WebApi.Tests/` | NUnit black-box tests through `WebApplicationFactory` |
| `src/package.json`, `src/pnpm-workspace.yaml`, `src/pnpm-lock.yaml` | One pnpm workspace for every JavaScript package (the SPA and the app), one lockfile. Install from `src/` |
| `src/ScribeWorks.Client/` | React SPA; `pnpm run build` emits straight into `src/ScribeWorks.WebApi/wwwroot` (gitignored) |
| `src/ScribeWorks.Client/src/**/*.spec.tsx` | Playwright component tests next to the component; screenshot baselines in `*.spec.tsx-snapshots/` (committed) |
| `src/ScribeWorks.Mobile/` | Expo app (expo-router). `app/` holds only routes; screens in `src/screens/`. See its README |
| `store/` | Release scripts Mobile release runs (`app_version.py`, `save_builds.py`), the store listing scripts (`push_listing.sh`, `stage_images.py`, `check_listing.py`, `testflight.py`) and their tests |
| `design/brand/` | Brand kit (SCR-13): logo, app icon, favicon, Rubric palette tokens for light and dark, and the rules for using them. Start here for any colour, icon or logo |
| `design/scr-2-v1/` | SCR-2 v1 mockups: every phone and web screen (HTML + light/dark PNGs) and decisions D6 to D16. The reference for building v1 |
| `design/scr-<key>-<name>/` | Mockups for each later Feature (SCR-3 summaries, 4 clean-up, 5 speakers, 6 LLM choice, 7 MCP, 8+10 sign-in and sharing, 9 webhooks, 11+12 websites, 558 lock-screen start, 559 hardware buttons, 560 the lock-screen card with SCR-556, 562 watch remote, 861 speakers found on the phone, 1027 voice profile re-plan on SCR-14, 1128 recording languages, 1132 first-run setup wizard and grouped Settings, 1133 denser phone screens, tap states and transitions at 412 dp): HTML, light/dark PNGs and a README with that Feature's decisions. `design/shoot-mockups.mjs` regenerates the PNGs |
| `docs/mobile-release.md` | How a build reaches TestFlight and Play, how the listing is pushed and submitted for review, and the one-time Expo, Apple and Play setup |
| `docs/lock-screen-card.md` | The lock-screen card while recording: what shows on Android and iPhone, the privacy rule, the widget's one-time Apple and EAS setup, and the device-check script for Android and TestFlight testers |
| `src/ScribeWorks.Mobile/modules/lock-card` | Local Expo module: our own native recorder (Kotlin service on Android, `AVAudioRecorder` on iOS), the pending-stops file and the lock-screen card |
| `src/ScribeWorks.Mobile/targets/lock-card` | iOS widget extension (`@bacons/apple-targets`) that draws the Live Activity and its Dynamic Island |
| `docs/locked-sync.md` | Transcribe and upload while the phone is locked: what happens after Stop on Android and iPhone, the limits, the settings, the privacy rule, the App Group setup, and the device-check script |
| `docs/speakers-on-phone.md` | Speakers found on the phone: what runs and in what order, windows and the join, what leaves the phone, People after the run, the fallback to the server, the setting and model download, the pinned sherpa-onnx version, and the device-check script |
| `docs/lock-screen-start.md` | Start a recording without unlocking: the risk, turning it on (Android tile, iPhone control, Siri), the hardware buttons (side key, Quick Tap, Action button, Back Tap), how each platform starts, states S9 to S23, and the device-check scripts for Android and TestFlight testers |
| `docs/phone-design-checks.md` | The phone app's design rules and the device-check script for an Android phone and an iPhone: pressed states, busy actions, haptics, transitions, back gestures, sheets, Reduce Motion, font size and density |
| `docs/live-updates.md` | Live updates: what updates, transports, reverse proxy, `SCRIBEWORKS_PUBLIC_URL` and the origin check, Redis and sticky sessions |
| `docs/webhooks.md` | Webhooks: personal and server webhooks, events, what a delivery looks like, checking the signature, retries, the delivery log, Zapier and n8n recipes, admin settings |
| `docs/identity-proxy.md` | Running behind an identity proxy (oauth2-proxy, Cloudflare Access, Pomerium): token and header modes, settings, pass-through paths, the phone |
| `docs/ai-models.md` | AI models and providers: Settings › AI, the "From environment" provider, per-task models and fallbacks, cost, upgrading from a single endpoint |
| `docs/database.md` | The database: SQLite by default, PostgreSQL through `SCRIBEWORKS_DB_CONNECTION`, migrations |
| `docs/storage.md` | Audio storage: the folder by default, an S3-compatible bucket through `SCRIBEWORKS_BLOB_S3_CONNECTION` |
| `docs/voice-profiles.md` | Voice profiles for operators: the switch, the voice-print key folder, retention, what is stored, and the four policy templates |
| `docs/watch-remote.md` | The watch remote: what a Wear OS or Apple Watch shows and does while the phone records, how the parts talk, and the device checks |
| `docs/summaries.md` | Summaries and the AI model: the endpoint and `SCRIBEWORKS_LLM_*`, a llama.cpp example, no-model behaviour, admin settings, templates |
| `docs/mcp.md` | Agents and MCP: the `/mcp` endpoint, the OAuth flow and consent, the tools, revoking, the admin switch |
| `docs/people.md` | Sign-up modes, allowed domains, approval, invites, roles, the first admin, sharing recordings |
| `docs/cleanup.md` | Clean-up and vocabulary: what is sent to the AI model (never audio), the modes, CSV import and export, what the phone does with the list |
| `src/Directory.Build.props`, `.editorconfig` | net10, warnings as errors, Sonar + Agoda analyzers, `TimeProvider`-only clock (`src/BannedSymbols.txt`) |
| `src/tools/` | `fetch-speaker-models.sh` downloads the two speaker models (segmentation and embedding) and checks them against `speaker-models.sha256`; the Dockerfile, CI and developers all use it. Models live in `SCRIBEWORKS_MODELS_PATH` (default `/app/models`); the image also carries a minimal LGPL `ffmpeg` built from a pinned, checksummed source release (Dockerfile stage `ffmpeg-minimal`; a new upload type needs its demuxer, parser and decoder added there). `measure-speakers-memory.sh <image>` prints the speaker finder's peak memory for 10, 30 and 60 minute recordings. Engine tests are Ignored without ffmpeg or the models unless `SCRIBEWORKS_REQUIRE_ENGINE=1` (CI) |
| `src/Dockerfile`, `src/docker-compose.yml` | Single image: node stage builds the SPA into wwwroot, then dotnet publish; runs as the non-root app user |
| `.github/workflows/` | `ci.yml` (pull requests only, never on main; backend, frontend, playwright-in-container, docker smoke; path-filtered `image` (amd64 and native arm64 build, smoke, ffmpeg check, memory measurement), mobile-checks, mobile-android-build, mobile-ios-build, store-scripts), `docker-publish.yml` (GHCR multi-arch `:latest` + `:sha` on main: one native build per architecture, joined with `imagetools create`), `mobile-release.yml` (EAS build + submit + listing + TestFlight), `store-listing.yml` (store/ PR check), `store-submit.yml` (submit for review), `ci-caches.yml` (Android and iOS build caches from main, on pushes that change the app) |

## Build / contribute

```bash
dotnet test src/ScribeWorks.slnx                     # run before pushing — CI's backend job runs exactly this
dotnet run --project src/ScribeWorks.WebApi          # dev: Kestrel on :5029, appsettings.Development.json
cd src && pnpm install --frozen-lockfile           # once: the whole workspace (SPA + app)
cd src/ScribeWorks.Client && pnpm run dev            # dev SPA on :3000, proxies /api -> :5029
cd src/ScribeWorks.Client && pnpm run format:check && pnpm run lint && pnpm test && pnpm run build   # CI's frontend job
pnpm --dir src/ScribeWorks.Mobile run check && pnpm --dir src/ScribeWorks.Mobile run export:android   # CI's mobile-checks job
python3 -I -m unittest discover -s store/tests      # CI's store-scripts job
cd src/ScribeWorks.Client && pnpm run test-ct        # component tests; screenshot asserts may false-fail locally (see below)
dotnet tool restore                               # once, for dotnet-ef
SCRIBEWORKS_DB_PATH=/tmp/x.db dotnet ef migrations add <Name> --project src/ScribeWorks.WebApi
docker compose -f src/docker-compose.yml up --build
```

Branch per work item (`feature/<SCR-key>-<slug>`), PR to `main`, the SCR key in the commit message.

## External resources

- [Agoda.IoC](https://github.com/Agoda-com/Agoda.IoC), the attribute-based DI this repo uses

## Important notes

- **Tests are black-box**: `WebApplicationFactory` through the HTTP surface (against a temp SQLite file when there is a database, and a Postgres tier when `SCRIBEWORKS_TEST_POSTGRES` is set); unit tests only for pure helpers. Fixtures inherit `ApiTestFixture`: `Client` is the bootstrap admin, `ClientFor(email)` signs in as anyone (test-only `Test` scheme, header `X-Test-User`), `AnonymousClient` is signed out, and `TestUsers` sets people up in each state. Naming: `Method_When_Should`. Never weaken or delete existing tests. See `.claude/skills/preserve-existing-tests/`.
- **DI via Agoda.IoC attributes** (`[RegisterSingleton]`/`[RegisterPerRequest]`/`[RegisterTransient]`) on the class. Don't register our own types with `services.Add*` in `Program.cs`.
- **One top-level type per file**, named after the type. Only exception: an interface with exactly one implementing class may sit in that class's file, above it.
- **Controllers are one-liners** delegating to services; contract declared via attributes (`[ProducesResponseType]` etc.); no loops/branching/business logic in actions. Services throw `NotFoundException` / `BadRequestException` / `ConflictException`, and the filter maps them to 404 / 400 / 409.
- **API view models and one request per screen.** See `.claude/skills/api-response-for-browser/`.
- **No `Date` objects in the SPA. Dates are pre-formatted strings from the server.** See `.claude/skills/no-browser-datetime/`.
- **The clock is `TimeProvider`.** `DateTime.Now`/`UtcNow` and friends are banned at build time; inject `TimeProvider`, and tests pin a `FakeTimeProvider`.
- **Read config at runtime** (via `IServiceProvider`/injected `IConfiguration`), not in top-level `Program` statements. `WebApplicationFactory` appends test overrides after that code has run, so it never sees them.
- **Outbound HTTP goes through a named `HttpClient`**, so a test stubs that socket by name (`ApiTestFixture.NamedHandlers`) rather than the code growing a test branch.
- **Env vars are prefixed `SCRIBEWORKS_`** (`_DB_PATH`, `_BLOB_PATH` (uploaded audio, default `/data/blobs`), `_ADMIN_EMAIL`, `_SEQ_URL`, `_SEQ_API_KEY`, `_DB_CONNECTION` (an Npgsql string: Postgres instead of SQLite, sign-in keys kept in it; `docs/database.md`), `_BLOB_S3_CONNECTION` (S3-compatible audio store instead of `_BLOB_PATH`; `docs/storage.md`), `_VOICE_KEYS_DIR` (folder for the voice-print key ring; required on Postgres before voice profiles can be turned on; `docs/voice-profiles.md`), `_MCP_GATEWAY_EMAIL_HEADER` (an MCP gateway names the caller on exactly `/mcp`; `docs/mcp.md`), `_SIGNUP_ENABLED`, `_ALLOWED_DOMAINS`, `_LLM_BASE_URL`, `_LLM_API_KEY`, `_LLM_MODEL`, `_LLM_CONTEXT_TOKENS`, `_LLM_TIMEOUT_SECONDS`, `_SPEAKERS_MAX_MINUTES`). `SCRIBEWORKS_ADMIN_EMAIL` is the first admin: that email becomes an approved admin on first sign-in, honoured only while no admin exists. Sign-in is Google (`_GOOGLE_CLIENT_ID`, `_GOOGLE_CLIENT_SECRET`) or an identity proxy, never both: `_AUTH_PROXY_TOKEN_HEADER` (+ `_TOKEN_ISSUER`, `_TOKEN_JWKS_URL`, `_TOKEN_AUDIENCE`, `_EMAIL_CLAIM`, `_NAME_CLAIM`) or `_AUTH_PROXY_EMAIL_HEADER` (+ `_NAME_HEADER`), with `_AUTH_PROXY_SIGN_OUT_URL`, `_AUTH_PROXY_NAME`, `_AUTH_PROXY_REQUIRE_APPROVAL` and `SCRIBEWORKS_TRUSTED_PROXIES`; see `docs/identity-proxy.md`. `_ENTRA_PROXY_TENANT_ID`, `_ENTRA_PROXY_CLIENT_ID` and `_ENTRA_PROXY_SCOPE` tell the phone how to sign in through Entra application proxy; see `docs/identity-proxy.md`. `_TEST_USER_EMAIL` with `_TEST_USER_PASSWORD` turns on password sign-in for that one app-store review account (`Infrastructure/Identity/Password/`, off behind a proxy). `_SIGNUP_ENABLED=false` makes Google sign-up invite only (anything else is approval) and `_ALLOWED_DOMAINS` approves those email domains at once (`docs/people.md`). Any `_LLM_BASE_URL` that is set adds a locked "From environment" provider in Settings › AI, and its model is the locked Default (`docs/ai-models.md`); `_LLM_TIMEOUT_SECONDS` reaches only that provider, and providers added in Settings get a fixed 120 s. `_SPEAKERS_MAX_MINUTES` (default 240) and `_MODELS_PATH` are read from the process environment, not `IConfiguration`. Logs go to the console, and to Seq too once `SCRIBEWORKS_SEQ_URL` is set. With `OTEL_EXPORTER_OTLP_ENDPOINT` set, those logs and the ASP.NET Core and runtime metrics go out over OTLP (`OTEL_EXPORTER_OTLP_PROTOCOL`, `OTEL_SERVICE_NAME`, `OTEL_LOGS_EXPORTER`, `OTEL_METRICS_EXPORTER`; `none` skips that signal). An unset endpoint exports nothing. Tracing is not exported.
  - `SCRIBEWORKS_REDIS_URL` is Redis for the event queue and the SignalR backplane. Unset means in-memory, which works for one instance only.
  - Events (`Features/Events/`): creating a recording (201) raises `transcript.ready` and `recording.uploaded` every time; a summary that ends Ready raises `summary.ready` (`SummaryWorker`), a finished clean-up run raises `cleanup.ready` (`CleanupJobRunner`) and `SpeakerNaming.RenameAsync` raises `speakers.named`, each with the event-specific fields in `RecordingEvent.Data`; the first audio upload raises no event and sends the owner `RecordingChanged` live. With the in-memory queue, events still waiting when the host stops are written to `pending-events.jsonl` beside the database (`SCRIBEWORKS_DB_PATH`) and put back at the next start. With Redis none of that runs.
  - `SCRIBEWORKS_TEST_REDIS_URL` points the tests that need Redis at one. Without it, those tests are skipped.
  - `SCRIBEWORKS_TEST_POSTGRES` points the Postgres tier at a database. Without it, those tests are skipped.
- **Live updates** go over SignalR at `/hubs/live` (`Features/Live/`). Only `Features/Live` touches `IHubContext`; everything else sends through `ILiveEvents`, and an architecture test holds that line. Inside a hub, read the caller from `Context.User`. `ICurrentUser` and `IHttpContextAccessor` are empty or stale under Server-Sent Events and long polling.
  - With `SCRIBEWORKS_REDIS_URL` set, `Features/Live/Scale` puts the hub on the Redis backplane and shares device-session ends between instances. It reads the setting at run time. `EventQueueProvider` and `RetryScheduleProvider` pick the Redis queue and retry schedule when it is set; Redis tests run only when `SCRIBEWORKS_TEST_REDIS_URL` is set. See [docs/live-updates.md](docs/live-updates.md) for proxies, sticky sessions and `SCRIBEWORKS_PUBLIC_URL`.
- **SQLite stays on ext4** (named Docker volume). Never bind-mount the DB onto a NAS/9p/SMB path.
- **Playwright screenshot baselines are environment-pinned.** `pnpm run test-ct` locally runs functional assertions fine, but `toHaveScreenshot()` will likely fail even on unchanged code, because your machine's fonts don't match the `mcr.microsoft.com/playwright:v1.62.0-resolute` image that generated the baselines and that CI runs in. Regenerate baselines only in that container, as README's Playwright section shows.
- **The app is one pnpm workspace package.** Add a dependency with `pnpm --dir src/ScribeWorks.Mobile add <pkg>` (Expo packages: `npx expo install <pkg>` from the app folder) and commit `src/pnpm-lock.yaml`. The server image never installs the app (`src/.dockerignore`).
- **App builds are EAS only.** `android/` and `ios/` are generated by `expo prebuild` and never committed. CI proves the native side compiles (`mobile-android-build`) only when native inputs change.

## Words

Before you finish any prose people read, run the `humanizer` skill (`.claude/skills/humanizer/`) on it. That covers READMEs, `docs/`, the design READMEs, UI text and PR descriptions, but not code or code comments.
