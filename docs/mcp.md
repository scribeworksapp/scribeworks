# Agents and MCP

ScribeWorks runs an MCP server, so an AI assistant such as Claude, Cursor or ChatGPT can search a person's recordings, read
their transcripts and summaries, and rename things, when that person lets it. This page is for the people who run the server
and the people who connect an agent.

## The endpoint

The server answers MCP over streamable HTTP at `<server>/mcp`, where `<server>` is `SCRIBEWORKS_PUBLIC_URL`, or the
address of the request when that is unset. Settings › Agents shows that address, with copy-and-paste setup for Claude
(claude.ai and Claude Code), Cursor, ChatGPT and other clients, unless `SCRIBEWORKS_MCP_URL` is set. Every call is
checked on its own, so there are no sessions to lose and nothing to configure for more than one instance.

Set `SCRIBEWORKS_PUBLIC_URL` to the address people really use. The addresses an agent is told about are built from it
when it is set, so a proxy that rewrites the host can't change them.

Set `SCRIBEWORKS_MCP_URL` when the address to paste is a gateway in front of `/mcp`, such as
`https://gateway.example/scribe-works/mcp`. Settings › Agents copies that address. The server still answers at `/mcp`,
and OAuth still names `<SCRIBEWORKS_PUBLIC_URL>/mcp` as its resource. A path is allowed. A user name, query or fragment
stops the server from starting. Unset, Settings copies `<server>/mcp`.

## Connecting an agent

Agents sign in with OAuth. The person doesn't paste a key anywhere.

1. The person gives the agent the `/mcp` address. The agent finds the server's OAuth endpoints from
   `/.well-known/oauth-protected-resource` and `/.well-known/oauth-authorization-server`, and registers itself at
   `/oauth/register`. Clients register without a secret and prove themselves with PKCE (S256).
2. The agent opens `/oauth/authorize` in the person's browser. ScribeWorks shows a consent page with the agent's name,
   its address and where the person goes afterwards. If they aren't signed in, it asks them to sign in first. A person
   still waiting for approval sees a waiting notice instead.
3. The consent page always grants reading: recordings, transcripts, summaries, tags and vocabulary. When the agent also asks to
   rename, a box for "Rename recordings and speakers, and edit your vocabulary" is ticked, and the person can untick it
   to keep the agent read-only. Deny sends the agent back with an access-denied error and saves nothing.
4. On Allow, the agent swaps the code for tokens at `/oauth/token`. An access token lasts one hour and the agent renews it
   with a refresh token that lasts 30 days. After 30 days without a renewal the connection shows "Sign-in expired" and the
   person connects again.

An agent may register only redirect addresses that are `https`, `http` on `localhost`, `127.0.0.1` or `[::1]`, or an app's
own scheme such as `cursor://`. A request that has expired, or was already answered, has to be started again from the agent.

## What an agent can do

An agent can reach only the recordings its person owns. A recording someone shared with them is not included. It can't
delete anything or change settings.

| Tool | What it does | Needs |
|---|---|---|
| `list_recordings` | Lists recordings, newest first, optionally between two dates, from one source or with one tag, and shows each recording's tags. Paged | Read |
| `search_recordings` | Searches titles and what was said. Each hit has the line, its time, who said it and a link that opens the recording at that moment | Read |
| `get_recording` | One recording: when, how long, its main language, how many 15-minute transcript pages there are, its speakers with their ids, and its tags | Read |
| `get_transcript` | The transcript, at most 15 minutes of audio at a time, with each line's time, speaker and link. Paged | Read |
| `get_audio_link` | A link to the recording's audio, so the file can go straight to disk (`curl -o`) without passing through the model. The link needs no sign-in and stops working after 1 hour. The result has the link, when it expires, the content type, a suggested file name and the duration. A recording with no stored audio gives an error | Read |
| `get_summary` | The summary: overview, then sections with their items, owners and times | Read |
| `list_action_items` | Action items from summaries, for one recording or a date range, with owner and link | Read |
| `rename_recording` | Changes a recording's title | Rename |
| `rename_speaker` | Names a speaker, or puts "Speaker N" back | Rename |
| `list_vocabulary` | The words in the person's own vocabulary, each with how to write it and the forms clean-up hears instead. Optional search. Paged | Read |
| `add_vocabulary_word` | Adds a word to the person's own vocabulary. With `cleanUpAgain`, it also cleans up again their recordings whose raw text has a heard-as form | Rename |
| `update_vocabulary_word` | Changes a word in the person's own vocabulary. Fields left out stay as they are. Takes `cleanUpAgain` too | Rename |

An agent with read access only gets a "not allowed" answer from the two rename tools and the two vocabulary write tools.
Agents change only the person's own vocabulary, never the server's list. They can read tags but not change them: there is no
tag tool. `list_recordings` takes the tag's name, and capital letters don't matter. A name that isn't one of the person's tags
gets an error that lists the ones that are. Activity records that a tag was used, not which one. `get_transcript` takes a `version` of `clean`
(the default) or `raw`; see the note in [Known limits](#known-limits).

## Seeing and revoking

Settings › Agents lists the agents the person has connected, when each connected, when it was last used and whether it can
rename. Revoke ends a connection at once: its tokens stop working. Each agent has an Activity page, which keeps 30 days of
what it called, on which recording and whether it worked.

Admins have a switch on the same page. With agent access off, nobody can connect an agent and every call from one already
connected is refused with a 403, `agents_off`. The connections are kept, and they work again when the switch goes back on.
Turning off or rejecting a person also revokes every agent they connected.

Which tools are called is also counted for the people who make ScribeWorks, without the arguments or the results.
[findings.md](findings.md) says what is sent and how to turn it off.

## Through an MCP gateway

Some deployments put an MCP gateway in front of ScribeWorks. The gateway signs people in upstream and tells ScribeWorks who is
calling by setting a request header on `/mcp`. Set `SCRIBEWORKS_MCP_URL` to the gateway address people paste into an agent,
and `SCRIBEWORKS_MCP_GATEWAY_EMAIL_HEADER` to that header's name (for example `x-user-email`). The header's value must be
exactly one usable email address. On a request whose raw path is exactly `/mcp`, ScribeWorks
trusts that header and the agent bearer is not needed. When the header name is unset or blank, `/mcp` accepts only OAuth agent bearers as today.

When the gateway forwards a named agent instead of a person (for example a scheduled job with no signed-in user), set
`SCRIBEWORKS_MCP_GATEWAY_AGENT_HEADER` to the header that carries the agent name and `SCRIBEWORKS_MCP_GATEWAY_AGENTS` to a
comma-separated list of `name=email` pairs (names are case-sensitive). On an exact `/mcp` request, a mapped agent header acts
as that person's account with the same approval and agent-access checks as the email header; agent activity records the agent
name. A usable email header still wins when both are present. An unmapped, blank or repeated agent header is refused with 403 and
does not fall back to the bearer; a missing agent header falls back to the email header or bearer as usual. When the agent
header name is unset, blank, or the map is empty, agent headers are ignored.

This setting does not make the header trustworthy by itself. A correct deployment **must**:

- strip or replace any client-supplied copy of the header on every request that reaches `/mcp`;
- ensure clients cannot reach ScribeWorks except through that gateway;
- forward the exact origin-form path `/mcp` unchanged (not `/MCP`, `/mcp/`, or a decoded spelling).

If any of these fail, anyone who can reach `/mcp` can act as anyone else.

The gateway connection shows on Settings › Agents like any other agent, with read and rename scope, while it is used.
Revoking that connection signs the gateway out; the person's next call through the gateway starts a new one.

The gateway creates or signs in people with the same `SignInThroughProxyAsync` path the browser proxy uses after it has read
an email. That path uses `SCRIBEWORKS_AUTH_PROXY_REQUIRE_APPROVAL` only when browser proxy sign-in is configured (when
`SCRIBEWORKS_AUTH_PROXY_TOKEN_HEADER` or `SCRIBEWORKS_AUTH_PROXY_EMAIL_HEADER` is set). With those headers configured, a person
who is new on their first gateway call is **Approved** immediately unless `SCRIBEWORKS_AUTH_PROXY_REQUIRE_APPROVAL` is `true`,
in which case they stay **Pending** until an admin approves them, except the configured bootstrap admin (`SCRIBEWORKS_ADMIN_EMAIL`):
when no **Approved** admin exists yet, that email is **Approved** and made admin on first sign-in (including the first gateway
call), even when proxy sign-in would otherwise require approval.

When only `SCRIBEWORKS_MCP_GATEWAY_EMAIL_HEADER` is set and browser proxy sign-in is not configured,
`SCRIBEWORKS_AUTH_PROXY_REQUIRE_APPROVAL` is ignored. The first gateway call for an unknown email creates an **Approved**
account (the same as proxy sign-in with approval off). Restrict who can reach the gateway, or have an admin **Reject** people
who should not be on the server.

## Behind a proxy

Agents carry their own OAuth tokens, so an identity proxy has to let these paths through untouched: `/mcp`, `/oauth/token`,
`/oauth/register`, `/oauth/revoke` and the two `/.well-known/oauth-` documents. ScribeWorks lists them as pass-through
paths in Settings › Sign-in; the full list is in [docs/identity-proxy.md](identity-proxy.md). `/oauth/authorize` is the one
agent page that is not a pass-through: it opens in the person's browser, so the proxy signs them in as usual.

## Known limits

- `get_transcript` returns the cleaned-up text by default. A recording that was never cleaned up comes back raw, and `note` says so. Ask for `version: raw` to get the raw text.
- An audio link works for anyone who has it until it expires, even for a recording that is left out of webhooks. Ask for a new one when it runs out.
- Agents see only what a person owns, never what was shared with them.
