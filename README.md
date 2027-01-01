<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="design/brand/logo/lockup-dark.svg">
    <img src="design/brand/logo/lockup-light.svg" alt="ScribeWorks" height="72">
  </picture>
</p>

<p align="center">
  <a href="https://scribeworks.app">Website</a> ·
  <a href="https://docs.scribeworks.app">Docs</a> ·
  <a href="https://docs.scribeworks.app/start/quickstart/">Run your own server</a>
</p>

## What is this?

ScribeWorks turns recorded conversations into text you can read, search and share, on a server you run yourself.

https://github.com/user-attachments/assets/2c3f3bad-c05d-44e5-a741-28ca2cab1078

[Watch it on YouTube](https://youtu.be/4i-0FOjLd60)

You record on your phone, import an audio file, or copy recordings from a Bluetooth voice recorder. By default the phone does the transcription itself, so no cloud speech service hears the audio, and then uploads the audio and transcript to your server. An admin can turn on server transcription, so people can have the server transcribe with bigger models; cloud speech models are a separate switch, off by default, and only for people who agree to them. In the web app you can search your recordings, read along, and click any line to hear it.

ScribeWorks can also:

- work out who said what, and let you name the voices
- tidy up a transcript and write a summary, using an AI model you choose
- share a recording with other people on your server
- let people who opt in fix wrong words in their transcripts on the web, with the admins seeing which words get corrected
- let an AI assistant such as Claude search and read your recordings over MCP
- start a recording from a locked phone, and pause or stop it from a watch

There is no ScribeWorks cloud. It is open source under the [MIT licence](LICENSE), and anyone can run it on their own infrastructure.

## Links

- [scribeworks.app](https://scribeworks.app) is the landing page.
- [docs.scribeworks.app](https://docs.scribeworks.app) is the user and admin guide.
- [Issues](https://github.com/scribeworksapp/scribeworks/issues) is the place for bugs and ideas.

<!-- The phone app's sign-in screen links to #deploy. Keep this anchor. -->

<a name="deploy"></a>To run your own server, follow the [Docker quickstart](https://docs.scribeworks.app/start/quickstart/). Every setting is listed in [docs/configuration.md](docs/configuration.md), and [docs/backups.md](docs/backups.md) covers backing up and restoring.

## Run it locally

You need the .NET 10 SDK, Node.js 22 and pnpm.

Start the server in one terminal. The two variables give you an account to sign in with, so you don't need to set up Google sign-in:

```bash
export SCRIBEWORKS_TEST_USER_EMAIL=dev@example.com
export SCRIBEWORKS_TEST_USER_PASSWORD=scribeworks-dev
dotnet run --project src/ScribeWorks.WebApi
```

Start the web app in another:

```bash
cd src
pnpm install
pnpm --dir ScribeWorks.Client run dev
```

Open http://localhost:3000, choose **Sign in with email** and use that email and password. The web app reloads as you edit it. Restart the server to pick up changes to the C# code.

That account is never an admin. To work on the admin screens, create a Google OAuth client with the redirect URI `http://localhost:5029/api/auth/google/callback`, then set `SCRIBEWORKS_GOOGLE_CLIENT_ID`, `SCRIBEWORKS_GOOGLE_CLIENT_SECRET` and `SCRIBEWORKS_ADMIN_EMAIL` (your Google email) before you start the server.

To build and run the phone app, see [its README](src/ScribeWorks.Mobile/README.md).

## Work on it

Create a branch, make your change and open a pull request to `main`. Run the tests for the part you changed first:

```bash
dotnet test src/ScribeWorks.slnx                  # server
pnpm --dir src/ScribeWorks.Client test            # web app; CI also runs lint, format:check and build
pnpm --dir src/ScribeWorks.Mobile run check       # phone app
```

[AGENTS.md](AGENTS.md) has the project layout and the coding rules, for people as well as coding agents. The [docs](docs) folder explains how each feature works, and [design](design) holds the brand kit and the mock-ups.

### Tests that need extra setup

Some server tests are skipped until you give them what they need:

| Tests | What to set up |
|---|---|
| Live updates across several servers | Run `docker run -d --rm -p 6379:6379 redis:7` and set `SCRIBEWORKS_TEST_REDIS_URL=localhost:6379` |
| PostgreSQL | Set `SCRIBEWORKS_TEST_POSTGRES` to the Npgsql connection string of a test database |
| Finding speakers | Put `ffmpeg` on the PATH, run `src/tools/fetch-speaker-models.sh ./models` and set `SCRIBEWORKS_MODELS_PATH` to that folder. Set `SCRIBEWORKS_REQUIRE_ENGINE=1` to make a missing one fail, as CI does |

### Component tests and screenshots

`pnpm --dir src/ScribeWorks.Client run test-ct` runs the web app's Playwright component tests. The screenshot checks will probably fail on your machine even when nothing changed, because your fonts differ from the ones in CI's container. If you change how a component looks, redraw its screenshots in that container:

```bash
cd src
docker run --rm -v "$PWD":/work -w /work mcr.microsoft.com/playwright:v1.62.0-resolute \
  bash -c "corepack enable && pnpm install --frozen-lockfile --filter scribe-works-client... && cd ScribeWorks.Client && pnpm exec playwright test -c playwright-ct.config.ts --update-snapshots=all"
```
