# Language server and errors for coding agents

This repo gives coding agents two things: compiler errors right after they edit a `.cs`, `.ts` or `.tsx`
file, and, for some tools, navigation (definition, references, types). You install the tooling once, by hand.
No hook installs anything, and nothing goes into the clone.

## Set up

```bash
bash scripts/agent-lsp.sh           # install
bash scripts/agent-lsp.sh --check   # what is missing
```

You need the .NET 10 SDK, Node 22.22.2 or later, and macOS, Linux or WSL. The script installs, into your home
folder and without `sudo`:

| What | Where | From |
|---|---|---|
| `claude-roslyn-lsp` 1.3.0 | `~/.dotnet/tools` | nuget.org only |
| The Roslyn server (about 70 MB) | `claude-roslyn-lsp`'s cache | Downloaded by `claude-roslyn-lsp install` |
| `typescript-language-server` 6.1.0 with TypeScript 6.0.3 | `~/.cache/scribeworks-agent-lsp/ts-lsp` | registry.npmjs.org only |
| A launcher for `typescript-language-server` | `~/.local/bin` or `~/bin`, if on `PATH` | |
| Claude Code plugins `roslyn-adapter` and `typescript-lsp` | `~/.claude` | `lahma/claude-roslyn-lsp` on GitHub, and Anthropic's official marketplace |

The two plugins are switched off user-wide after install. `.claude/settings.json` turns them on for this repo.
Your global npm packages are not touched. A second run while one is in progress exits non-zero.

TypeScript errors after an edit need none of this. They come from the `tsc` in each package's `node_modules`, so
`cd src && pnpm install --frozen-lockfile` is enough for them.

## What each tool gets

| Tool | C# | TypeScript |
|---|---|---|
| Cursor | Errors after each file write | Errors after each file write |
| Claude Code | Navigation and errors from `roslyn-adapter` | Navigation and errors from `typescript-lsp` |
| Codex | Navigation through the `lsp-roslyn` MCP server, errors after each edit | Errors after each edit. No navigation |

In Cursor this adds no navigation: use grep for symbols. For C# diagnostics in the Problems panel, accept the
DotRush extension that `.vscode/extensions.json` recommends.

Claude Code cloud sessions do not start plugin language servers, according to Anthropic's documentation.

## Claude Code

The install script above sets up both plugins. Restart Claude Code after it. If the first session says the
`roslyn` server failed to connect, restart once more: its two halves were downloading at the same time. The
`csharp-lsp` plugin is off in this repo because its server, `csharp-ls`, does not report analyzer rules.

### Start the session inside the repo

The server opens the solution of the folder Claude Code was started in, and keeps it for the whole session. `cd` and
`--add-dir` do not move it. With several worktrees, start one session in each: a session's server refuses files in
another worktree.

### Getting the errors

- **You edited with Edit or Write in the main session:** errors come back by themselves. The first ones take about 30
  seconds, while the solution loads.
- **You are a subagent, or you wrote the file with a shell command:** nothing comes back by itself. Call
  `getDiagnostics` with the file's `path`, `scope: "file"` and `includeAnalyzers: true`. The tool may be deferred: find
  it with ToolSearch, `roslyn getDiagnostics`.
- **`status: "loading"`:** wait 15 seconds and call again.
- **A file you have just created:** an empty answer may only mean the server has not noticed the file yet. Wait 10 seconds
  and call again. If it is still empty, build that project once.

### Your session was started somewhere else

You cannot point the running server at this repo. Check each file you edit with the script instead, which works from any
folder and any worktree:

```bash
bash <repo>/scripts/agent-lsp.sh --check    # if it says something is missing, run it without --check
printf '{"cwd":"%s","tool_input":{"file_path":"%s"}}' <repo> <repo>/src/<file>.cs |
  python3 <repo>/scripts/agent-lsp-diag.py
```

Use absolute paths. The first run only starts the server and prints nothing, so run it again after about 30 seconds.
No output can mean "no new errors" or "still loading"; the last line of
`~/.cache/scribeworks-agent-lsp/diag.log` says which.

If you can choose how the session starts, start it inside the repo.

## Codex: trust the project and its hooks

Codex ignores `.codex/config.toml` and `.codex/hooks.json` until you trust the project, and asks separately
before it runs the hooks (`/hooks` in the Codex TUI reviews them later). The MCP server offers only read-only
tools, because it runs outside Codex's sandbox. Before you run the install script, the `lsp-roslyn` server fails
to start.

## What the hooks do

- After an edit (Cursor `postToolUse` with matcher `Write`, Codex `PostToolUse`), `scripts/agent-lsp-diag.py`
  checks the edited files and returns errors to the agent, at most 20 lines. It always exits 0.
- Claude Code has no edit hook: its plugins report errors themselves.

Errors are tagged `[new]` or `[pre-existing]`, compared with the previous check of the same file in the same
session. Output appears only when at least one error is new, and then it lists the old ones too. The first check
of a file in a session has nothing to compare with, so it tags everything `[new]`.

## Limits

- Only the edited files are reported. An edit in `ScribeWorks.Core.Client` that breaks the SPA or the phone app
  shows up in a full `tsc` run or in CI.
- C# reports compiler, banned-API and analyzer errors for the edited file. It does not run tests or check other
  files, so run `dotnet test src/ScribeWorks.slnx` before pushing.
- ESLint and Prettier are not run.
- A TypeScript file that no `tsconfig.json` includes reports nothing.
- The first C# check after a break is silent while the Roslyn server starts. A brand-new C# file with no error
  costs about 7 seconds once.
- A TypeScript check takes about 1 to 2 seconds in the SPA and the core package and 3 to 8 seconds in the phone
  app. The first one, with no build info yet, takes about 6 seconds in the SPA and 10 in the phone app (measured on
  an Apple silicon laptop). The limit is 25 seconds. On a very busy machine a check can hit it; it then returns
  nothing and writes `timeout` or `busy` to `diag.log`.
- Claude Code's TypeScript server may use the installed TypeScript 6.0.3 rather than the SPA's 5.9, because it
  looks for a workspace copy from the repo root and the packages are under `src/`. The after-edit check for Cursor
  and Codex always uses the package's own.
- Native Windows is not covered. Use WSL.

The Roslyn server the hook starts exits after 60 minutes without use, and after 8 hours in any case.

## Logs and troubleshooting

- **`dnx` fails with "Failed to read NuGet.Config due to unauthorized access":** your `~/.nuget` belongs to another
  user. Set `DOTNET_CLI_HOME` to a folder you own, under `env` in `~/.claude/settings.json`.
- **Anything else:** run `dnx claude-roslyn-lsp@1.4.0 --yes doctor` inside the repo. It names the solution it would open.
- **Leave `CLAUDE_ROSLYN_LSP_SHARE=off` set.** With sharing on, the language server lost the solution when the plugin's
  other server restarted, and then reported every file as clean.

Everything is under `~/.cache/scribeworks-agent-lsp/` (`AGENT_LSP_CACHE_DIR` overrides it). Nothing is sent anywhere.

- `install.log`: the install.
- `diag.log`: one JSON line per check (time, tool, repo, error counts), with no source text, paths or session IDs.
  A check that gave no answer has `"skipped"` with the reason: `bad-payload`, `host-starting`, `host-loading`,
  `timeout`, `busy`, `no-solution`, `no-roslyn`, `no-tsconfig`, `no-node-modules`, `tsc-failed` or `error-<type>`.

To see whether a check can see an error at all (it writes a probe file and removes it):

```bash
python3 scripts/agent-lsp-diag.py --self-test src/ScribeWorks.WebApi
```

```bash
python3 scripts/agent-lsp-diag.py --self-test src/ScribeWorks.Client
```

No C# navigation in Claude Code: run `dotnet restore src/ScribeWorks.slnx`. From a Codex shell, `--check` can
report `UNVERIFIED` and the install cannot run, because the sandbox blocks it. Run both in your own terminal.
