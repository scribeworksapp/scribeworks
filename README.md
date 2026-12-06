# ScribeWorks

ScribeWorks is open source under the MIT licence, so you can deploy it on your own infrastructure.

## Stack

The server is ASP.NET Core (.NET 10) with a React SPA (Vite, TypeScript and Tailwind in `src/ScribeWorks.Client`). Both ship in one container, which every push to `main` publishes to GHCR. The phone app is Expo, in `src/ScribeWorks.Mobile`, and EAS builds it ([docs/mobile-release.md](docs/mobile-release.md)).

Data lives in SQLite through EF Core. Migrations are committed, and the server applies them on startup.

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

The speaker engine's tests need `ffmpeg` on the PATH and the speaker models. Fetch the models with `src/tools/fetch-speaker-models.sh ./models` and set `SCRIBEWORKS_MODELS_PATH` to that folder. Without them those tests show as Ignored, with the reason; set `SCRIBEWORKS_REQUIRE_ENGINE=1` (CI does) to make a missing one a failure.

`pnpm run build` compiles the SPA straight into `src/ScribeWorks.WebApi/wwwroot` (gitignored), and the API serves it from there in production. The Docker image is wired the same way.

## Configuration

| Variable | What |
|---|---|
| `SCRIBEWORKS_ADMIN_EMAIL` | The first admin: this email becomes an approved admin when it first signs in, only while no admin exists. Everyone else who signs in waits for an admin to approve them. Unset means nobody is admin |
| `SCRIBEWORKS_GOOGLE_CLIENT_ID`, `SCRIBEWORKS_GOOGLE_CLIENT_SECRET` | Google OAuth client for sign-in (redirect URI `<server>/api/auth/google/callback`). With neither Google nor a proxy header set, the sign-in page says sign-in isn't configured and nobody can sign in. Can't be set together with a proxy header |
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
| `SCRIBEWORKS_MODELS_PATH` | Folder with the two speaker models (`segmentation.onnx`, `embedding.onnx`), default `/app/models`, where the Docker image already has them. From source, fetch them with `src/tools/fetch-speaker-models.sh <folder>`. Finding speakers also needs `ffmpeg` on the PATH (in the image already). Processing a recording loads both models into memory, so give the container headroom (the amount has not been measured yet) |
| `SCRIBEWORKS_DB_PATH` | SQLite file, default `/data/scribe-works.db` |
| `SCRIBEWORKS_SEQ_URL`, `SCRIBEWORKS_SEQ_API_KEY` | When set, logs go to Seq as well as the console |
| `SCRIBEWORKS_PUBLIC_URL` | The address people and phones reach the server at, such as `https://scribe.example.com`. Open the web app at exactly this origin: live updates refuse (403) a browser on any other, so set it behind a TLS proxy or when people use another host name ([docs/live-updates.md](docs/live-updates.md)) |
| `SCRIBEWORKS_REDIS_URL` | Redis for the event queue and the live-updates backplane, when more than one instance runs. Unset is in-memory, one instance only. With it set, the event queue and webhook retries live in Redis too; see [docs/webhooks.md](docs/webhooks.md) |

`GET /health` is anonymous and reports the commit the image was built from.

## Clean-up and vocabulary

After an upload, ScribeWorks can tidy the transcript with the same AI model the summaries use: punctuation, paragraphs,
fewer fillers, and your own words spelt the way you want them. The raw transcript stays as it was, and each recording
switches between Clean, Changes and Raw. Clean-up sends the AI model the transcript's text and your vocabulary, never audio.
It does nothing until an AI model is set up. Vocabulary is a personal list plus a server list that admins edit, and both
import and export as CSV. [docs/cleanup.md](docs/cleanup.md) covers what is sent, the modes, the CSV format and what the
phone does with the list.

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
