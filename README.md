# ScribeWorks

ScribeWorks. Open source under the MIT licence; deploy it on your own infrastructure.

## Stack

ASP.NET Core (.NET 10), React SPA (Vite + TypeScript + Tailwind in `src/ScribeWorks.Client`). One container, published to GHCR on every push to `main`. A phone app (Expo) in `src/ScribeWorks.Mobile`, built on EAS ([docs/mobile-release.md](docs/mobile-release.md)).

Data lives in SQLite through EF Core; migrations are committed and applied on startup.

## Run locally

Two processes side by side; the Vite dev server proxies `/api` to Kestrel, so the browser only ever talks to the Vite origin (no CORS setup):

```bash
dotnet run --project src/ScribeWorks.WebApi   # Kestrel on :5029, settings from appsettings.Development.json
cd src && pnpm install && cd ScribeWorks.Client && pnpm run dev   # Vite with HMR on :3000, proxies /api -> :5029
```

Open http://localhost:3000. Nobody can sign in yet: Google sign-in and phone sign-in arrive later, so `/api` answers 401 until then.

Tests:

```bash
dotnet test src/ScribeWorks.slnx                 # backend integration tests
cd src/ScribeWorks.Client && pnpm test           # frontend unit tests (also: lint, format:check, build)
```

`pnpm run build` compiles the SPA straight into `src/ScribeWorks.WebApi/wwwroot` (gitignored), which the API serves in production — same wiring as the Docker image.

## Configuration

| Variable | What |
|---|---|
| `SCRIBEWORKS_ADMIN_EMAIL` | The first admin: this email becomes an approved admin when it first signs in, only while no admin exists. Everyone else who signs in waits for an admin to approve them. Unset means nobody is admin |
| `SCRIBEWORKS_GOOGLE_CLIENT_ID`, `SCRIBEWORKS_GOOGLE_CLIENT_SECRET` | Google OAuth client for sign-in (redirect URI `<server>/api/auth/google/callback`). Unset means the sign-in page says Google sign-in isn't configured and nobody can sign in |
| `SCRIBEWORKS_DB_PATH` | SQLite file, default `/data/scribe-works.db` |
| `SCRIBEWORKS_SEQ_URL`, `SCRIBEWORKS_SEQ_API_KEY` | Also log to Seq when set; console only otherwise |

`GET /health` is anonymous and reports the commit the image was built from.

## Component tests (Playwright)

```bash
cd src/ScribeWorks.Client && pnpm run test-ct   # functional assertions; screenshots may false-fail locally
```

Screenshot assertions (`toHaveScreenshot()`) will likely fail on your machine even on unchanged code: the fonts installed there don't match the container the baselines were generated in. To update a baseline after changing a component, regenerate it inside the image CI uses:

```bash
cd src
docker run --rm -v "$PWD":/work -w /work mcr.microsoft.com/playwright:v1.62.0-resolute \
  bash -c "corepack enable && pnpm install --frozen-lockfile --filter scribe-works-client... && cd ScribeWorks.Client && pnpm exec playwright test -c playwright-ct.config.ts --update-snapshots=all"
```

## Deploy

`docker-publish.yml` pushes `ghcr.io/<owner>/<repo>:latest` and `:<sha>` on every push to `main`. `src/docker-compose.yml` is the shape to run it in.
The database sits on a named volume at `/data`, never a bind mount onto a NAS path.
