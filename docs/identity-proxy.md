# Running ScribeWorks behind an identity proxy

Some companies put internal apps behind an identity proxy (oauth2-proxy, Cloudflare Access, Pomerium) and won't enable
Google sign-in. ScribeWorks can trust that proxy instead: the proxy signs people in, and ScribeWorks reads who they are.
Nobody sees a ScribeWorks sign-in page, and the phone app keeps working. This page is for the admin who sets that up.

Proxy sign-in and Google sign-in never run together. If a proxy header is set while `SCRIBEWORKS_GOOGLE_CLIENT_ID` or
`SCRIBEWORKS_GOOGLE_CLIENT_SECRET` is set, the server refuses to start.

## What each mode trusts

Proxy sign-in is on when one of two settings is present. With neither, it is off and every other proxy setting is ignored.

| Mode | Turned on by | What ScribeWorks trusts | Use it when |
|---|---|---|---|
| Token | `SCRIBEWORKS_AUTH_PROXY_TOKEN_HEADER` | A signed JWT in that header. ScribeWorks checks the signature against the issuer's keys, the issuer, the audience (if set) and the expiry. It does not matter who sent it. | The proxy can pass a signed token. This is the recommended mode. |
| Header | `SCRIBEWORKS_AUTH_PROXY_EMAIL_HEADER` | A plain email header, and only when the connection comes from loopback or from an address in `SCRIBEWORKS_TRUSTED_PROXIES`. Nothing is signed, so the network is the protection. | The proxy can only set plain headers. |

Setting both headers stops startup. Every startup error names the setting at fault and never prints its value.

In token mode, a forged token fails the signature check, so a client that reaches ScribeWorks directly still can't pretend
to be someone. In header mode, anyone who can reach ScribeWorks from a trusted address can. Keep that address list short.

## Settings

All settings are environment variables. Nothing is fetched at startup: in token mode the issuer's keys are fetched on first
use, cached for an hour, and re-read at most once a minute when a token names a key ScribeWorks hasn't seen.

| Variable | Default | What it does |
|---|---|---|
| `SCRIBEWORKS_AUTH_PROXY_TOKEN_HEADER` | unset | Turns on token mode. The header holding the proxy's signed JWT. A leading `Bearer ` is stripped, so `Authorization` works. |
| `SCRIBEWORKS_AUTH_PROXY_TOKEN_ISSUER` | unset | Required in token mode. The token's `iss`, matched exactly. An `https` URL, or `http` to `127.0.0.1`, `[::1]` or `localhost` only. |
| `SCRIBEWORKS_AUTH_PROXY_TOKEN_JWKS_URL` | unset | Where to fetch the signing keys. Unset means ScribeWorks reads `<issuer>/.well-known/openid-configuration` and follows its `jwks_uri`. Same URL rules as the issuer. |
| `SCRIBEWORKS_AUTH_PROXY_TOKEN_AUDIENCE` | unset | When set, the token's `aud` must contain it. Set it whenever the proxy gives you one. |
| `SCRIBEWORKS_AUTH_PROXY_EMAIL_CLAIM` | `email` | The claim holding the person's email. |
| `SCRIBEWORKS_AUTH_PROXY_NAME_CLAIM` | `name` | The claim holding the display name. With none, the email's local part is used. |
| `SCRIBEWORKS_AUTH_PROXY_EMAIL_HEADER` | unset | Turns on header mode. The header holding the person's email. |
| `SCRIBEWORKS_AUTH_PROXY_NAME_HEADER` | unset | Header mode only: an optional header with the display name. |
| `SCRIBEWORKS_AUTH_PROXY_SIGN_OUT_URL` | unset | Where the web goes after Sign out has ended the ScribeWorks session: a path starting with a single `/`, or an absolute http(s) URL without a user name or password. With none set there is no Sign out, and the menu tells people to sign out of the proxy. |
| `SCRIBEWORKS_AUTH_PROXY_NAME` | `Company sign-in` | What people see the proxy called, as in "Signed in through Acme sign-in". |
| `SCRIBEWORKS_AUTH_PROXY_REQUIRE_APPROVAL` | `false` | `true` makes a new person wait for an admin to approve them. Any value but `true` or `false` stops startup. |
| `SCRIBEWORKS_TRUSTED_PROXIES` | unset | Comma-separated CIDRs or single addresses, such as `172.18.0.0/16, fd00::/8`. See below. |
| `SCRIBEWORKS_PUBLIC_URL` | unset | The address people and phones reach the server at, such as `https://scribe.example.com`. Set it behind a proxy. |
| `SCRIBEWORKS_EXTRA_PUBLIC_URLS` | unset | Comma-separated absolute http(s) origins that are this same server. A request whose host matches one uses that origin as the phone's sign-in issuer. An entry that isn't an absolute http(s) URL stops startup. |

**`SCRIBEWORKS_TRUSTED_PROXIES`** does two jobs. In header mode, it lists who may send the identity header. In every mode,
a request from one of those addresses takes its client address from the last `X-Forwarded-For` entry (one hop). `X-Forwarded-Proto` and
`X-Forwarded-Host` are never trusted; the scheme and host come from `SCRIBEWORKS_PUBLIC_URL`. Loopback always counts as
trusted for the header. An entry that isn't a CIDR or an address stops startup.

**`SCRIBEWORKS_PUBLIC_URL`** matters here because the phone's sign-in issuer comes from it. Without it, the issuer is the
server's internal address, which the phone can't use, and the server logs a warning at startup. When the server is also
reached on another hostname, list that origin in `SCRIBEWORKS_EXTRA_PUBLIC_URLS`. A request whose host matches it gets
that origin as the issuer, so the phone is not sent back to `SCRIBEWORKS_PUBLIC_URL`. The match uses the request's host,
not `X-Forwarded-Host`.

## People

- A new person is created on their first visit, named from the proxy (or the email's local part), and **approved at once**.
  Set `SCRIBEWORKS_AUTH_PROXY_REQUIRE_APPROVAL=true` to make them wait, as they do with Google.
- `SCRIBEWORKS_ADMIN_EMAIL` still names the first admin.
- Sign-up mode, allowed domains and invites don't apply. Creating an invite answers 409 `proxy_sign_in`, and People hides Invite people.
- A person an admin has rejected or disabled gets no session. The web shows a page saying so.
- ScribeWorks reads the proxy's identity on every request outside the pass-through list below, not only page loads. It
  issues the usual session cookie. If the proxy later sends a different person, the cookie is replaced with theirs.
  If the proxy sends nobody, an existing cookie keeps working.
- That cookie lasts up to 14 days. See [Block direct access](#block-direct-access).

## Pass-through paths

These paths carry their own credentials, so the proxy must let them through untouched. ScribeWorks never reads proxy
identity on them.

| Path | Why |
|---|---|
| `/api/app/` | The phone: uploads, reads, live updates and the sign-in code exchange, each with the phone's own key |
| `/api/hooks/fetch` | Webhook receivers fetch a payload with the token in their delivery |
| `/health` | Health checks |
| `/mcp` | AI agents, with their own OAuth tokens |
| `/.well-known/oauth-protected-resource` | Agents discover how to sign in |
| `/.well-known/oauth-authorization-server` | Agents discover how to sign in |
| `/oauth/token`, `/oauth/register`, `/oauth/revoke` | Agents swap and refresh their tokens |

`/oauth/authorize` and `/api/oauth/consent/*` stay **behind** the proxy, because a person must be signed in there.

Matching is case-insensitive and by path segment: `/Health` is `/health`, `/health/x` is on the list, and `/healthz` is not.
Write the proxy's rules with the same meaning. Settings › Sign-in lists these paths for you to copy.

The `/mcp` and OAuth rows are listed before the agent feature is available on your server. A path that doesn't exist costs nothing.

### Strip the identity headers on every route

In header mode, a client can send the email and name headers itself. The proxy must **remove** them from each incoming
request, and then set its own on the routes where it authenticates. Do this on **every** route, the pass-through routes
included. ScribeWorks never reads the headers on a pass-through route, but a proxy rule that skips authentication may
also skip its own header handling, and a forged header would then reach the app. Token mode doesn't need this: a forged
token fails the signature check.

## The phone

The phone app signs in through the system browser, the same way as without a proxy:

1. The app asks `GET /api/app/auth/options` (anonymous) to check the address is a ScribeWorks server.
2. It opens the confirm page in the browser. That page is behind the proxy, so the proxy sends the person to the company
   sign-in and back. ScribeWorks then knows who they are and shows a code.
3. The app swaps the code for its own key with `POST /api/app/auth/device-sessions/exchange`. That call has no proxy session
   and no key yet, so it is the one other anonymous call on `/api/app/`.

From then on the phone calls `/api/app/...`, which the proxy lets through. ScribeWorks serves `/api/app/{rest}` exactly as it
serves `/api/{rest}`, and live updates use `/api/app/hubs/live` (the same as `/hubs/live`). On `/api/app/`, **only the phone's key counts**:
cookies and proxy identity are ignored, and a missing or wrong key answers 401, even on endpoints that are anonymous under `/api/`.

The app never talks to your identity provider, except on a server behind Microsoft Entra application proxy set up as in
[Behind Microsoft Entra application proxy](#behind-microsoft-entra-application-proxy). There the phone signs in to Entra
in the system browser before ScribeWorks hands it a device key. A phone build and the server ship together: a phone built
for this feature can't sign in to a server from before it (`/api/app/auth/options` answers 404 there).

The phone sends its key as the `access_token` query value on `/api/app/hubs/live`, because a WebSocket can't carry a header.
Strip that value from the proxy's access logs for that path.

## Settings › Sign-in

Admins open Settings › Sign-in to see how the server is set up. The page shows:

- The mode in use: Google, proxy token or proxy header.
- The proxy settings, read-only, each with the variable that sets it. Change them in the environment and restart.
- How new people are treated (approved on first visit, or waiting).
- The pass-through paths above.
- **Check headers**, a diagnostic for "what did this request carry?". It shows the address the request came from and whether it counts as a trusted proxy, then each check in order using the labels on the page: Came from (header mode only), Token header or Email header, Signature, Issuer and audience, Expiry, Email, and Name or Name header. The first
  failed check comes with a plain sentence about what to fix, such as "Token expired 3 min ago" or "Audience is grafana, expected scribeworks-prod". It also says whether this page loaded because of your proxy sign-in or only because of an existing session cookie, which
  tells you whether the proxy is really reaching ScribeWorks. It never shows a token, a signature or a header other than the email and name.

Open it through the proxy, as the person you want to check. If the checks pass but the page says "Your existing session
(cookie)", the headers are not arriving.

## Block direct access

Proxy sign-in is only as strong as the proxy. Make the server unreachable except through it: publish the container's port on
the proxy's network only, or bind it to loopback, and firewall the rest. A session cookie lasts up to 14 days, so someone removed from the
identity provider keeps access wherever the server can be reached directly. Remove a person's ScribeWorks access in People
as well when they leave.

## Behind Microsoft Entra application proxy

Microsoft Entra application proxy (App Proxy) sits in front of ScribeWorks with Entra pre-authentication on the published URL.
You could publish a sub-path such as `/api/app/` as a separate App Proxy application with **Passthrough** pre-authentication,
but many security teams will not allow unauthenticated publishing, and the flow below does not need it. The phone cannot put its
device key in `Authorization: Bearer` and still satisfy App Proxy, so ScribeWorks follows Microsoft's
[native client app](https://learn.microsoft.com/en-us/entra/identity/app-proxy/application-proxy-configure-native-client-application)
pattern: a separate Entra app registration, an Entra access token in `Authorization`, and the device key in
`X-ScribeWorks-Key`. Leave **Microsoft Entra ID** pre-authentication on the main application; you do not need **Passthrough**.

This is not the same as proxy token or header mode above. App Proxy and Entra validate the bearer token; ScribeWorks reads
`X-ScribeWorks-Key` only. The settings `SCRIBEWORKS_AUTH_PROXY_TOKEN_HEADER` and `SCRIBEWORKS_AUTH_PROXY_EMAIL_HEADER` are for
oauth2-proxy, Cloudflare Access, and similar products. They are not where the phone's key goes.

### When this applies

Use this section when ScribeWorks is published as an App Proxy enterprise application with **pre-authentication** set to
**Microsoft Entra ID**. That applies to the whole published URL unless you add a separate Passthrough application for part of
the path (see above). If you do publish the phone's paths that way, the phone works as in [The phone](#the-phone) above and you
do not need this section. If App Proxy is not in the path, ignore this section and follow the rest of this page as written.

### Entra app registration for the phone

Create a **public client** in the same tenant as the App Proxy application. Microsoft documents the flow as publishing a
native client application for App Proxy; the names below match the Entra admin center when this was written.

1. **App registrations** → **New registration**. Name it (for example `ScribeWorks mobile`). Set **Supported account types** to
   **Accounts in this organizational directory only** (single tenant). Register it.
2. **Authentication** → **Add a platform** → **Mobile and desktop applications**. Add redirect URI `scribeworks://entra-signed-in`.
   Do not add separate **iOS** or **Android** platform entries; only **Mobile and desktop applications** with that custom redirect
   URI. `scribeworks://entra-signed-in` is for Entra sign-in on the phone. `scribeworks://signed-in` is ScribeWorks' handoff after
   the confirm page.
3. **API permissions** → **Add a permission** → **APIs my organization uses** → search for the App Proxy application for this
   ScribeWorks site → **Delegated permissions** → `user_impersonation` → **Add permissions** → **Grant admin consent** for the
   tenant.
4. Copy back to whoever runs the ScribeWorks server:
   - **Application (client) ID** of the new registration (for example `aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee`).
   - The **scope string**: the App Proxy application's **external URL** with `/user_impersonation` appended, for example
     `https://scribe.example.com/user_impersonation`. Do **not** use the `*.msappproxy.net` hostname as the scope. Entra accepts
     any scope under `msappproxy.net` without checking the App Proxy app, and the phone would receive a token for the wrong
     resource.

### Server settings

Set all three Entra proxy variables or leave all three unset. If only one or two are set, the server stops at startup and names
the missing variable. Startup errors never print a value.

| Variable | Example | What it does |
|---|---|---|
| `SCRIBEWORKS_ENTRA_PROXY_TENANT_ID` | `11111111-2222-3333-4444-555555555555` | Entra directory (tenant) ID. The phone uses it when it signs in to Microsoft. |
| `SCRIBEWORKS_ENTRA_PROXY_CLIENT_ID` | `aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee` | Application (client) ID of the public client registration above. |
| `SCRIBEWORKS_ENTRA_PROXY_SCOPE` | `https://scribe.example.com/user_impersonation` | Scope the phone requests. Must be the App Proxy external URL plus `/user_impersonation`, not an `msappproxy.net` host. |

The confirm page puts these three values into the `scribeworks://signed-in` redirect as query parameters so the store build
stays tenant-agnostic. You still set them on the server.

`SCRIBEWORKS_PUBLIC_URL` must be the App Proxy **external URL** people and phones use (for example `https://scribe.example.com`).
If phones reach the server on another hostname, add that origin to `SCRIBEWORKS_EXTRA_PUBLIC_URLS`. If the hostname on the sign-in
reply is not listed, the phone ignores the redirect.

Only when the App Proxy application's **internal URL** uses a different hostname from its **external URL** and **Translate URLs in
headers** is enabled does ScribeWorks see the internal host in `Host`. Then an `SCRIBEWORKS_EXTRA_PUBLIC_URLS` entry for the
external hostname does not match, and the phone's sign-in issuer comes from `SCRIBEWORKS_PUBLIC_URL` alone. Set that variable to the
external URL the phone uses, and do not list the internal hostname in `SCRIBEWORKS_EXTRA_PUBLIC_URLS`. When internal and external
URLs share the same hostname, nothing changes here and `SCRIBEWORKS_EXTRA_PUBLIC_URLS` works as described above.

### What the phone sends

Once the phone has a device key, every call to ScribeWorks except the live-updates WebSocket carries:

- `Authorization: Bearer <Entra access token>` so App Proxy pre-authentication succeeds.
- `X-ScribeWorks-Key: <device key>` so ScribeWorks authenticates the phone on `/api/app/`.

During sign-in, `POST /api/app/auth/device-sessions/exchange` sends only the Entra token in `Authorization`; the phone does not
have a device key yet.

The live-updates hub at `/api/app/hubs/live` still sends the device key as the `access_token` query value on every server,
because a WebSocket cannot carry those headers. That query token does not satisfy App Proxy pre-authentication.

Older phones that send only `Authorization: Bearer` with the device key still work on servers without the Entra proxy settings.

Sign-in uses the system browser with authorization code and PKCE (`expo-auth-session`). Conditional Access grant control
**Require multifactor authentication** works with that flow. These grant controls block the app: **Require approved client app**,
**Require app protection policy**, **Require device to be marked as compliant**, and **Require Microsoft Entra hybrid joined
device**. The app does not use the device code flow, so a tenant-wide block on device code flow does not affect this path.

### Limits in this release

- **Live updates:** The hub still passes the device key as `access_token` in the query string (see [The phone](#the-phone)), which
  does not satisfy App Proxy pre-authentication. WebSocket live updates through App Proxy are not supported yet; pull to refresh on
  the phone works.
- **Expired Microsoft sign-in:** When the Entra access token expires and refresh fails, API calls fail until the person signs in
  again on the phone. There is no in-app "Microsoft sign-in expired" flow yet.

### Checking the App Proxy setup

1. On the phone, type the App Proxy external URL. Instead of "not a ScribeWorks server," the app should open the system browser
   (it recognised App Proxy on the address).
2. The browser opens the ScribeWorks confirm page; App Proxy's Microsoft sign-in appears in front of it. Sign in to Microsoft in
   the browser (App Proxy asks first) and press **Continue** on the confirm page. The browser returns to the app through
   `scribeworks://signed-in` with the Entra settings in the redirect; nobody types a code. The app then always opens Microsoft
   sign-in once more (`scribeworks://entra-signed-in`) for its own access token. That step comes after the confirm page, because
   the phone learns the client ID and scope only from that redirect. With an existing browser session this usually passes straight
   through.
3. In Entra **Sign-in logs**, find a successful sign-in for the new public client application.
4. Record and upload on the phone.

## Examples

Replace the example hosts. Each shows the ScribeWorks settings, then the proxy's side. Check the product's own docs for
your version; the names below were right when this was written.

<!-- oauth2-proxy: https://oauth2-proxy.github.io/oauth2-proxy/configuration/overview/ (pass_authorization_header, pass_user_headers, skip_auth_routes, skip_auth_strip_headers) -->
### oauth2-proxy, token mode

oauth2-proxy can pass the OIDC ID token in `Authorization: Bearer`. The issuer is your OIDC provider's issuer, and the audience is the client id.

```sh
SCRIBEWORKS_PUBLIC_URL=https://scribe.example.com
SCRIBEWORKS_AUTH_PROXY_TOKEN_HEADER=Authorization
SCRIBEWORKS_AUTH_PROXY_TOKEN_ISSUER=https://login.example.com
SCRIBEWORKS_AUTH_PROXY_TOKEN_AUDIENCE=scribeworks-client-id
SCRIBEWORKS_AUTH_PROXY_SIGN_OUT_URL=/oauth2/sign_out
```

```toml
# oauth2-proxy.cfg
upstreams = ["http://scribeworks:8080"]
pass_authorization_header = true
skip_auth_routes = [
  "(?i)^/api/app(/|$)",
  "(?i)^/api/hooks/fetch(/|$)",
  "(?i)^/health(/|$)",
  "(?i)^/mcp(/|$)",
  "(?i)^/\\.well-known/oauth-protected-resource(/|$)",
  "(?i)^/\\.well-known/oauth-authorization-server(/|$)",
  "(?i)^/oauth/(token|register|revoke)(/|$)",
]
```

Check on a real phone sign-in that `Authorization` still reaches ScribeWorks on `/api/app/`. If your oauth2-proxy strips it
on skipped routes (`skip_auth_strip_headers` is on by default), turn that option off and strip the identity headers in the proxy in front instead.

### oauth2-proxy, header mode

```sh
SCRIBEWORKS_PUBLIC_URL=https://scribe.example.com
SCRIBEWORKS_AUTH_PROXY_EMAIL_HEADER=X-Forwarded-Email
SCRIBEWORKS_TRUSTED_PROXIES=172.18.0.0/16     # the network oauth2-proxy connects from
SCRIBEWORKS_AUTH_PROXY_SIGN_OUT_URL=/oauth2/sign_out
```

Use the same `skip_auth_routes` as above, and leave `pass_user_headers = true` (the default), which sends `X-Forwarded-Email`.
`skip_auth_routes` does **not** clear headers a client sends, so the proxy in front of oauth2-proxy (or oauth2-proxy itself) must remove
them on every route. With Caddy in front:

```caddyfile
scribe.example.com {
    request_header -X-Forwarded-Email
    request_header -X-Forwarded-User
    request_header -X-Forwarded-Preferred-Username
    reverse_proxy oauth2-proxy:4180
}
```

oauth2-proxy has no display-name header, so people are named from their email until `SCRIBEWORKS_AUTH_PROXY_NAME_HEADER` points at one you set.

<!-- Cloudflare Access: https://developers.cloudflare.com/cloudflare-one/identity/authorization-cookie/validating-json/ (Cf-Access-Jwt-Assertion, certs URL, AUD tag) -->
### Cloudflare Access, token mode

Cloudflare adds the signed token as `Cf-Access-Jwt-Assertion`. The issuer is `https://<team>.cloudflareaccess.com`, the keys are at `/cdn-cgi/access/certs`, and the audience is the application's AUD tag (Zero Trust › Access › Applications › the app › Additional settings).

```sh
SCRIBEWORKS_PUBLIC_URL=https://scribe.example.com
SCRIBEWORKS_AUTH_PROXY_TOKEN_HEADER=Cf-Access-Jwt-Assertion
SCRIBEWORKS_AUTH_PROXY_TOKEN_ISSUER=https://acme.cloudflareaccess.com
SCRIBEWORKS_AUTH_PROXY_TOKEN_JWKS_URL=https://acme.cloudflareaccess.com/cdn-cgi/access/certs
SCRIBEWORKS_AUTH_PROXY_TOKEN_AUDIENCE=<the AUD tag>
```

In Access, add a **Bypass** policy (or a separate application) for each pass-through path, with the same segment rule: `/api/app`,
`/api/hooks/fetch`, `/health`, `/mcp`, `/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`,
`/oauth/token`, `/oauth/register`, `/oauth/revoke`. Leave `/oauth/authorize` under the normal policy. Cloudflare's token has an `email` claim and no
`name` claim, so people are named from their email. Sign out with `https://acme.cloudflareaccess.com/cdn-cgi/access/logout`.
Token mode needs no header stripping.

<!-- Pomerium: https://www.pomerium.com/docs/reference/jwt-claim-headers (X-Pomerium-Jwt-Assertion, jwt_issuer_format, pass_identity_headers) -->
### Pomerium, token mode

Pomerium signs `X-Pomerium-Jwt-Assertion`. Its issuer is the route's host name by default, which is not a URL, so set
`jwt_issuer_format: uri` in Pomerium to make it `https://scribe.example.com/`, and give ScribeWorks that exact value, trailing slash included. Pomerium has no
discovery document at the issuer, so set the keys URL. The audience is the route's host name.

```sh
SCRIBEWORKS_PUBLIC_URL=https://scribe.example.com
SCRIBEWORKS_AUTH_PROXY_TOKEN_HEADER=X-Pomerium-Jwt-Assertion
SCRIBEWORKS_AUTH_PROXY_TOKEN_ISSUER=https://scribe.example.com/
SCRIBEWORKS_AUTH_PROXY_TOKEN_JWKS_URL=https://scribe.example.com/.well-known/pomerium/jwks.json
SCRIBEWORKS_AUTH_PROXY_TOKEN_AUDIENCE=scribe.example.com
```

```yaml
jwt_issuer_format: uri
routes:
  - from: https://scribe.example.com
    to: http://scribeworks:8080
    pass_identity_headers: true
    allow_any_authenticated_user: true       # or your own policy
  - from: https://scribe.example.com
    prefix: /api/app/
    to: http://scribeworks:8080
    allow_public_unauthenticated_access: true
  # repeat the public route for each other pass-through path
```

Pomerium's `prefix` matching is case-sensitive, and it can't express "this path and below, but not `/healthz`" exactly the way ScribeWorks does. Use `path` for `/health` and `/mcp`, and `prefix` with a trailing slash for the others, then test with a mixed-case path.
Because the JWKS address is the same host, the ScribeWorks server must be able to reach Pomerium at that URL (or point the setting at an internal address).

## Checking it works

1. Open ScribeWorks through the proxy in a private window. You should land signed in, with "Signed in through <name>" in the header.
2. Open Settings › Sign-in as an admin and press Check headers. Every row should read passed.
3. From a machine that is not the proxy, call a protected endpoint such as `/api/recordings` directly with a made-up identity header or token. It should answer 401 (anonymous endpoints such as `/api/me` and `/api/auth/options` answer 200 as signed out), or the connection should fail (see [Block direct access](#block-direct-access)).
4. Send the email header to a pass-through path, such as `/health`, through the proxy. The proxy must have removed it.
5. Sign in on the phone, then record and upload.
