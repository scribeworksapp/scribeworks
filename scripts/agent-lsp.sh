#!/usr/bin/env bash
# Installs the language server tooling that coding agents use in this repo, into your home folder (never into the
# clone). Nothing is installed until you run it.
#
#   bash scripts/agent-lsp.sh                 install now (exit non-zero on failure)
#   bash scripts/agent-lsp.sh --check         report what is missing; exit non-zero if anything is
#   bash scripts/agent-lsp.sh --hook <name>   session-start hook for cursor | claude | codex: silent when installed,
#                                             otherwise tells the agent how to install; installs nothing, exits 0
#
# What it installs (pins below):
#   csharp-ls                    C# language server that Claude Code's csharp-lsp plugin runs
#   claude-roslyn-lsp + Roslyn   C# errors for the after-edit hook, and the Roslyn MCP server for Codex
#   typescript-language-server   with its own TypeScript, for Claude Code's typescript-lsp plugin
#   the two Claude Code plugins  installed once, switched off user-wide; this repo turns them on in .claude/settings.json
# The C# tools come from nuget.org and the TypeScript ones from registry.npmjs.org, whatever your own feeds say.
# TypeScript errors after an edit need none of this: the hook runs each package's own tsc.
# No sudo. Works with bash 3.2 (macOS default) and Linux/WSL. Needs the .NET 10 SDK and Node 22.22.2 or later.
# Log: ${AGENT_LSP_CACHE_DIR:-$HOME/.cache/agent-lsp}/install.log

CSHARP_LS_VERSION=0.28.0
ROSLYN_LSP_VERSION=1.3.0
TS_LSP_VERSION=6.1.0
# typescript-language-server needs tsserver.js, which TypeScript 7 does not ship.
TYPESCRIPT_VERSION=6.0.3
NODE_MINIMUM=22.22.2
CLAUDE_PLUGINS="csharp-lsp@claude-plugins-official typescript-lsp@claude-plugins-official"
PINS="csharp-ls=$CSHARP_LS_VERSION claude-roslyn-lsp=$ROSLYN_LSP_VERSION roslyn=installed typescript-language-server=$TS_LSP_VERSION typescript=$TYPESCRIPT_VERSION"

SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
ROOT=$(cd "$SCRIPT_DIR/.." && pwd)
CACHE_DIR=${AGENT_LSP_CACHE_DIR:-$HOME/.cache/agent-lsp}
LOG="$CACHE_DIR/install.log"
LOCK="$CACHE_DIR/install.lock"
STAMP="$CACHE_DIR/installed"
TOOLS_DIR="$HOME/.dotnet/tools"
TS_DIR="$CACHE_DIR/ts-lsp"
TS_BIN="$TS_DIR/node_modules/.bin/typescript-language-server"
CLAUDE_HOME=${CLAUDE_CONFIG_DIR:-$HOME/.claude}
export DOTNET_NOLOGO=1

log() { { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >>"$LOG"; } 2>/dev/null; }

is_windows() { case "$(uname -s 2>/dev/null)" in MINGW* | MSYS* | CYGWIN*) return 0 ;; esac; return 1; }

have() { command -v "$1" >/dev/null 2>&1; }

# run_timeout <seconds> <cmd...>: timeout/gtimeout when present; macOS has neither by default, so fall back to perl's
# alarm (it survives exec, so the command itself is killed by SIGALRM). Without any of them the limit is not enforced.
run_timeout() {
    local secs=$1
    shift
    if have timeout; then timeout "$secs" "$@"
    elif have gtimeout; then gtimeout "$secs" "$@"
    elif have perl; then perl -e '$s = shift @ARGV; alarm $s; exec { $ARGV[0] } @ARGV or exit 127' "$secs" "$@"
    else "$@"; fi
}

find_dotnet() {
    if have dotnet; then command -v dotnet; return 0; fi
    local c
    for c in "${DOTNET_ROOT:-/nonexistent}/dotnet" "$HOME/.dotnet/dotnet"; do
        [ -x "$c" ] && { echo "$c"; return 0; }
    done
    return 1
}

node_ok() {
    have node && have npm && node -e '
        const have = process.versions.node.split(".").map(Number), want = process.argv[1].split(".").map(Number);
        const i = want.findIndex((w, n) => have[n] !== w);
        process.exit(i < 0 || have[i] > want[i] ? 0 : 1);
    ' "$NODE_MINIMUM" 2>/dev/null
}

# tools_nuget_config: a NuGet config with nuget.org as its only source, written to the cache dir. The two .NET tools
# never come from the repo's or your own NuGet.config, where another feed could serve a package with the same id and
# version.
tools_nuget_config() {
    local c="$CACHE_DIR/tools-nuget.config"
    mkdir -p "$CACHE_DIR" 2>/dev/null || return 1
    cat >"$c.tmp$$" <<'XML' || return 1
<?xml version="1.0" encoding="utf-8"?>
<configuration>
  <packageSources>
    <clear />
    <add key="nuget.org" value="https://api.nuget.org/v3/index.json" protocolVersion="3" />
  </packageSources>
</configuration>
XML
    mv -f "$c.tmp$$" "$c" || return 1
    echo "$c"
}

json_escape() { printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' | tr '\n' ' '; }

# emit <harness> <text>: the SessionStart output each harness documents.
emit() {
    local text
    text=$(json_escape "$2")
    case "$1" in
        cursor) printf '{"additional_context": "%s"}\n' "$text" ;;
        *) printf '{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"%s"}}\n' "$text" ;;
    esac
}

claude_plugin_installed() { # <plugin id>
    [ -f "$CLAUDE_HOME/plugins/installed_plugins.json" ] && grep -q "\"$1\"" "$CLAUDE_HOME/plugins/installed_plugins.json"
}

# Cheap enough for the hook (no dotnet, node or claude process).
quick_ok() {
    local p
    [ -x "$TOOLS_DIR/csharp-ls" ] && [ -x "$TOOLS_DIR/claude-roslyn-lsp" ] && [ -x "$TS_BIN" ] || return 1
    [ -f "$STAMP" ] && [ "$(cat "$STAMP" 2>/dev/null)" = "$PINS" ] || return 1
    if have claude; then
        for p in $CLAUDE_PLUGINS; do claude_plugin_installed "$p" || return 1; done
    fi
    return 0
}

# ---- --check ---------------------------------------------------------------------------------

# can_write <dir>: really tries to create a file (a sandbox can refuse a write that access(2) allows). When the
# directory does not exist yet, the nearest existing parent is tried.
can_write() {
    local d=$1 f
    while [ ! -d "$d" ] && [ "$d" != "/" ] && [ "$d" != "." ]; do d=$(dirname "$d"); done
    f=$(mktemp "$d/.agent-lsp-probe.XXXXXX" 2>/dev/null) || return 1
    rm -f "$f"
}

# sandbox_note: prints why this shell looks sandboxed and returns 0, or returns 1 when it does not.
sandbox_note() {
    if [ -n "${CODEX_SANDBOX:-}" ]; then echo "this shell runs in Codex's sandbox (CODEX_SANDBOX=$CODEX_SANDBOX)"; return 0; fi
    if ! can_write "$CACHE_DIR"; then echo "this shell cannot write to $CACHE_DIR (a read-only or sandboxed shell)"; return 0; fi
    return 1
}

do_check() {
    local missing=0 unverified=0 dn out note p
    if [ -x "$TOOLS_DIR/csharp-ls" ]; then echo "OK      csharp-ls ($TOOLS_DIR/csharp-ls)"; else echo "MISSING csharp-ls (expected at $TOOLS_DIR/csharp-ls)"; missing=1; fi
    if [ -x "$TOOLS_DIR/claude-roslyn-lsp" ]; then echo "OK      claude-roslyn-lsp ($TOOLS_DIR/claude-roslyn-lsp)"; else echo "MISSING claude-roslyn-lsp (expected at $TOOLS_DIR/claude-roslyn-lsp)"; missing=1; fi
    if dn=$(find_dotnet) && "$dn" --list-runtimes 2>/dev/null | grep -q '^Microsoft\.NETCore\.App 10\.'; then
        echo "OK      .NET 10 runtime"
    else
        echo "MISSING .NET 10 runtime (install the .NET 10 SDK)"
        missing=1
    fi
    if [ -x "$TOOLS_DIR/claude-roslyn-lsp" ]; then
        # `doctor` starts Roslyn and talks to it over a Unix socket; Codex's sandbox refuses that bind, so a failure
        # there says nothing about whether Roslyn is installed.
        if out=$(run_timeout 25 "$TOOLS_DIR/claude-roslyn-lsp" doctor 2>&1); then
            echo "OK      Roslyn server (claude-roslyn-lsp doctor exits 0)"
        elif note=$(sandbox_note); then
            echo "UNVERIFIED Roslyn server (claude-roslyn-lsp doctor cannot run here: $note). Run 'bash scripts/agent-lsp.sh --check' in your own shell."
            unverified=1
        else
            echo "MISSING Roslyn server (claude-roslyn-lsp doctor fails; run: $TOOLS_DIR/claude-roslyn-lsp install)"
            missing=1
        fi
    fi
    if node_ok; then echo "OK      Node $(node -v)"; else echo "MISSING Node $NODE_MINIMUM or later, with npm"; missing=1; fi
    if [ -x "$TS_BIN" ] && [ -f "$TS_DIR/node_modules/typescript/lib/tsserver.js" ]; then
        echo "OK      typescript-language-server ($TS_BIN)"
        have typescript-language-server || echo "WARN    typescript-language-server is not on PATH, so Claude Code cannot start it"
    else
        echo "MISSING typescript-language-server (expected at $TS_BIN)"
        missing=1
    fi
    if have claude; then
        for p in $CLAUDE_PLUGINS; do
            if claude_plugin_installed "$p"; then echo "OK      Claude plugin $p"; else echo "MISSING Claude plugin $p"; missing=1; fi
        done
    else
        echo "SKIPPED Claude plugins (claude CLI not on PATH)"
    fi
    for p in "$ROOT"/src/*/tsconfig.json; do
        [ -f "$p" ] || continue
        [ -x "$(dirname "$p")/node_modules/.bin/tsc" ] ||
            echo "WARN    no node_modules in $(dirname "$p"): no TypeScript errors after edits there (cd src && pnpm install --frozen-lockfile)"
    done
    if [ "$missing" -ne 0 ]; then
        echo "Something is missing. Run: bash scripts/agent-lsp.sh"
        return 1
    fi
    if [ "$unverified" -ne 0 ]; then
        echo "Nothing is known to be missing, but the Roslyn server could not be checked from this shell."
        return 2
    fi
    return 0
}

# ---- install ---------------------------------------------------------------------------------

step() { # step <name> <cmd...>
    local name=$1
    shift
    log "step $name: $*"
    if "$@" >>"$LOG" 2>&1; then
        log "step $name: ok"
        return 0
    fi
    log "step $name: FAILED"
    return 1
}

# write_launcher <name> <script body>: puts a small launcher in a user bin dir that is on PATH, which is where Claude
# Code's plugins look for their servers. An existing file that this script did not write is left alone.
write_launcher() {
    local name=$1 body=$2 d target
    for d in "$HOME/.local/bin" "$HOME/bin"; do
        case ":$PATH:" in *":$d:"*) ;; *) continue ;; esac
        [ -d "$d" ] && [ -w "$d" ] || continue
        target="$d/$name"
        if [ -e "$target" ] && ! grep -q 'generated by agent-lsp.sh' "$target" 2>/dev/null; then
            log "$target exists and is not ours; left alone"
            return 0
        fi
        printf '#!/bin/sh\n# generated by agent-lsp.sh\n%s\n' "$body" >"$target" && chmod +x "$target" || return 1
        log "wrote launcher $target"
        return 0
    done
    log "no writable user bin dir on PATH for the $name launcher"
    echo "Note: put $HOME/.local/bin on PATH and run this again, or Claude Code cannot start $name."
    return 0
}

# installed_version <id>: the version of a global dotnet tool, empty when it is not installed (or dotnet cannot say).
installed_version() {
    "$DOTNET" tool list --global 2>/dev/null | awk -v id="$1" 'tolower($1) == id { print $2; exit }'
}

# swap_in_tool <id> <version> <stage dir>: move a tool installed in a staging tool path into $TOOLS_DIR.
# Every path other sessions use ($TOOLS_DIR/<id>) is replaced by rename(2), which is atomic: a reader sees the old
# tool or the new one, never a gap. (`dotnet tool update` itself uninstalls the old version first and installs
# the new one seconds later, and $TOOLS_DIR/<id> does not exist in between.)
swap_in_tool() {
    local id=$1 ver=$2 stage=$3 old
    [ -d "$stage/.store/$id/$ver" ] && [ -e "$stage/$id" ] || return 1
    mkdir -p "$TOOLS_DIR/.store/$id" || return 1
    rm -rf "$TOOLS_DIR/.store/$id/$ver"
    mv "$stage/.store/$id/$ver" "$TOOLS_DIR/.store/$id/$ver" || return 1
    if ! mv -f "$stage/$id" "$TOOLS_DIR/$id"; then
        rm -rf "$TOOLS_DIR/.store/$id/$ver"
        return 1
    fi
    for old in "$TOOLS_DIR/.store/$id"/*; do # versions no shim points at any more
        [ -d "$old" ] && [ "$(basename "$old")" != "$ver" ] && rm -rf "$old"
    done
    return 0
}

# install_tool <name> <id> <version> [dotnet args...]: make <version> of the global tool <id> the installed one.
#  - already installed at exactly that version: do nothing, so a re-run needs no network;
#  - another version is installed (other sessions may be running it): install the new one into a staging tool
#    path first, then swap it in by rename, so the tool path never disappears;
#  - not installed, or staging is not possible: `dotnet tool update --global`.
install_tool() {
    local name=$1 id=$2 ver=$3 have_ver stage
    shift 3
    have_ver=$(installed_version "$id")
    if [ "$have_ver" = "$ver" ] && [ -x "$TOOLS_DIR/$id" ]; then
        log "step $name: $id $ver is already installed; skipping the update"
        return 0
    fi
    if [ -n "$have_ver" ] && [ -e "$TOOLS_DIR/$id" ]; then
        stage="$TOOLS_DIR/.agent-lsp-stage.$$"
        rm -rf "$stage"
        if ! step "$name" run_timeout 300 "$DOTNET" tool install --tool-path "$stage" "$id" --version "$ver" "$@"; then
            rm -rf "$stage"
            return 1
        fi
        if swap_in_tool "$id" "$ver" "$stage"; then
            log "step $name: $id $have_ver replaced by $ver without removing $TOOLS_DIR/$id"
            rm -rf "$stage"
            return 0
        fi
        rm -rf "$stage"
        log "step $name: could not swap in $id $ver; falling back to dotnet tool update"
    fi
    step "$name" run_timeout 300 "$DOTNET" tool update --global "$id" --version "$ver" "$@"
}

# The TypeScript server goes into its own folder, so your global npm packages (and your global tsc) are not touched.
install_ts_lsp() {
    local want="$TS_LSP_VERSION $TYPESCRIPT_VERSION"
    if [ -x "$TS_BIN" ] && [ "$(cat "$TS_DIR/.versions" 2>/dev/null)" = "$want" ]; then
        log "step typescript-language-server: already installed; skipping"
    else
        mkdir -p "$TS_DIR" || return 1
        (cd "$TS_DIR" && step typescript-language-server run_timeout 300 npm install --prefix "$TS_DIR" \
            --registry=https://registry.npmjs.org/ --ignore-scripts --no-audit --no-fund \
            "typescript-language-server@$TS_LSP_VERSION" "typescript@$TYPESCRIPT_VERSION") || return 1
        echo "$want" >"$TS_DIR/.versions"
    fi
    write_launcher typescript-language-server "exec \"$TS_BIN\" \"\$@\""
}

# Claude Code's csharp-lsp plugin starts `csharp-ls` from PATH. Two things commonly break that: $HOME/.dotnet/tools is
# not on PATH, and csharp-ls needs DOTNET_ROOT when the SDK is not in a default location (Homebrew).
link_csharp_ls() {
    local body
    body=$(cat <<'SH'
if [ -z "$DOTNET_ROOT" ]; then
    d=$(command -v dotnet) && r=$("$d" --list-runtimes 2>/dev/null | sed -n 's/^Microsoft\.NETCore\.App [^ ]* \[\(.*\)\/shared\/Microsoft\.NETCore\.App\]$/\1/p' | tail -1) && [ -n "$r" ] && export DOTNET_ROOT="$r"
fi
exec "$HOME/.dotnet/tools/csharp-ls" "$@"
SH
)
    write_launcher csharp-ls "$body"
}

install_claude_plugins() {
    local p
    have claude || return 0
    for p in $CLAUDE_PLUGINS; do
        claude_plugin_installed "$p" && continue
        # a machine that never ran Claude Code does not know Anthropic's official marketplace yet
        if ! run_timeout 60 claude plugin marketplace list 2>/dev/null | grep -q 'claude-plugins-official'; then
            step claude-marketplace run_timeout 120 claude plugin marketplace add anthropics/claude-plugins-official || return 1
        fi
        step claude-plugin run_timeout 180 claude plugin install "$p" || return 1
        # The install enables the plugin for every project on the machine. Turn that user-level switch off: this repo
        # turns it on for itself through enabledPlugins in .claude/settings.json.
        step claude-plugin-user-off run_timeout 60 claude plugin disable --scope user "$p" ||
            log "could not switch the plugin off user-wide; run: claude plugin disable --scope user $p"
    done
}

do_install() {
    local dn cfg
    log "install: start (pins: $PINS)"
    if ! dn=$(find_dotnet); then
        log "install: FAILED dotnet not found; install the .NET 10 SDK"
        return 1
    fi
    DOTNET=$dn
    if ! node_ok; then
        log "install: FAILED Node $NODE_MINIMUM or later (with npm) not found"
        return 1
    fi
    if ! cfg=$(tools_nuget_config); then
        log "install: FAILED could not write $CACHE_DIR/tools-nuget.config"
        return 1
    fi
    mkdir -p "$TOOLS_DIR"
    install_tool csharp-ls csharp-ls "$CSHARP_LS_VERSION" --configfile "$cfg" || return 1
    install_tool claude-roslyn-lsp claude-roslyn-lsp "$ROSLYN_LSP_VERSION" --configfile "$cfg" || return 1
    step roslyn-server run_timeout 600 "$TOOLS_DIR/claude-roslyn-lsp" install || return 1
    link_csharp_ls
    install_ts_lsp || return 1
    install_claude_plugins || return 1
    printf '%s\n' "$PINS" >"$STAMP"
    log "install: done"
    return 0
}

# lock_state: prints alive, stale or unknown for an install.lock that exists. "unknown" means the lock cannot be
# judged from here (its pid file is unreadable, or the process cannot be signalled, as in a sandbox).
lock_state() {
    local pid err
    if [ -e "$LOCK/pid" ]; then
        pid=$(cat "$LOCK/pid" 2>/dev/null) || { echo unknown; return; }
    else
        pid=""
    fi
    case "$pid" in
        "")
            # no pid yet: the other run is just past mkdir; alive unless the lock is old
            if [ -z "$(find "$LOCK" -maxdepth 0 -mmin +30 2>/dev/null)" ]; then echo alive; else echo stale; fi
            ;;
        *[!0-9]*) echo stale ;;
        *)
            if err=$(kill -0 "$pid" 2>&1); then
                # a live pid can be a recycled one: when ps can say what it is, it has to be this script
                if ps -p "$pid" -o command= 2>/dev/null | grep -q .; then
                    if ps -p "$pid" -o command= 2>/dev/null | grep -q 'agent-lsp'; then echo alive; else echo stale; fi
                else
                    echo alive
                fi
            else
                case "$err" in *[Pp]ermitted*) echo unknown ;; *) echo stale ;; esac
            fi
            ;;
    esac
}

# take_lock: mkdir is atomic, so of two concurrent callers exactly one wins.
# Returns 0 with the lock held, 1 when a live install holds it, 2 when it cannot be taken for another reason.
LOCK_WHY=""
take_lock() {
    mkdir -p "$CACHE_DIR" 2>/dev/null
    if mkdir "$LOCK" 2>/dev/null; then return 0; fi
    if [ ! -d "$LOCK" ]; then
        LOCK_WHY="cannot create $LOCK: $CACHE_DIR is not writable from this shell"
        return 2
    fi
    case "$(lock_state)" in
        alive) return 1 ;;
        unknown)
            LOCK_WHY="$LOCK exists but this shell cannot tell whether its install is still running"
            return 2
            ;;
    esac
    log "removing stale install lock"
    rm -rf "$LOCK" 2>/dev/null
    if mkdir "$LOCK" 2>/dev/null; then return 0; fi
    LOCK_WHY="the install lock $LOCK is stale but cannot be replaced from this shell"
    return 2
}

do_foreground() {
    take_lock
    case $? in
        0) ;;
        1)
            echo "An install is already running (see $LOG). Nothing was installed by this run." >&2
            return 1
            ;;
        *)
            echo "Cannot start the install from this shell: $LOCK_WHY. Run it in your own terminal." >&2
            return 1
            ;;
    esac
    trap 'rm -rf "$LOCK"' EXIT
    echo $$ >"$LOCK/pid"
    echo "Installing the language server tooling (log: $LOG) ..."
    if do_install; then
        echo "Done."
        do_check
        return $?
    fi
    echo "Install failed. Last log lines:"
    tail -15 "$LOG"
    return 1
}

# ---- hooks -----------------------------------------------------------------------------------

do_hook() {
    local h=$1
    case "$h" in cursor | claude | codex) ;; *) return 0 ;; esac
    if is_windows; then
        emit "$h" "Language server setup is not covered on native Windows. See docs/agent-lsp.md."
        return 0
    fi
    quick_ok && return 0
    emit "$h" "The language server tools for this repo are not set up on this machine (optional). To set them up, the person you work for runs: bash scripts/agent-lsp.sh (it installs into their home folder; ask them before running it yourself). Until then use grep to navigate. See docs/agent-lsp.md."
    return 0
}

main() {
    case "${1:-}" in
        --check) do_check ;;
        --hook) do_hook "${2:-}"; exit 0 ;;
        -h | --help) sed -n '2,20p' "$0" ;;
        "") do_foreground ;;
        *) echo "unknown option: $1" >&2; return 2 ;;
    esac
}

main "$@"
