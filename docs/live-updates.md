# Live updates

Open ScribeWorks screens update when something changes on the server, without a reload. The web app and the phone app hold a SignalR connection to `/hubs/live`, and the server sends each screen a small event naming what changed. The screen then reads it again through the API. Events carry ids only, never titles, names or text.

## What updates live

| Event | Who gets it | Sent when |
|---|---|---|
| `recordingChanged` | the recording's owner | a recording is uploaded, its transcript is ready, it is renamed, or its summary, clean-up or speakers finish or fail |
| `recordingDeleted` | the recording's owner | a recording is deleted |
| `devicesChanged` | the person | a phone signs in, or a phone's session ends for any reason |
| `accountChanged` | the person | an admin approves or rejects them |
| `peopleChanged` | every admin | someone new signs up and waits for approval, or a person is approved or rejected |
| `transcriptionChanged` | every admin | the server transcription settings, a model download or a transcription on the server changes |

A person waiting for approval can connect, and the only event they get is `accountChanged`, which moves the Pending page on by itself. When a phone's session is ended from the web, the server closes that phone's connection at once, and the phone signs out.

Someone with no connection open misses the event, and their screens read fresh data the next time they load.

## Transports

SignalR tries WebSockets first. When a network blocks them it falls back to Server-Sent Events, and then to long polling. All three are on by default and need nothing from you, as long as the reverse proxy lets them through (below).

A browser's connection closes when the cookie it opened with expires. A phone's session has no expiry time on its connection, so its socket closes on the server's check instead: every open connection is checked once a minute, and the ones whose person was rejected or removed, or whose phone session has ended or expired, are closed within 60 seconds.

## Running locally

`dotnet run --project src/ScribeWorks.WebApi` serves the hub on `:5029`. The Vite dev server on `:3000` proxies `/hubs` to it with `ws: true` and without `changeOrigin`, so the browser's `Host` and `Origin` stay `localhost:3000` and pass the origin check. Leave `SCRIBEWORKS_PUBLIC_URL` unset for the dev loop.

## SCRIBEWORKS_PUBLIC_URL and the origin check

So that another website can't open the hub with a signed-in person's cookie, the server refuses (403) any `/hubs` request whose `Origin` header differs from ScribeWorks' own origin. Its own origin is the scheme, host and port of `SCRIBEWORKS_PUBLIC_URL`, and of each origin in `SCRIBEWORKS_EXTRA_PUBLIC_URLS`. When the public URL is unset, the server uses the scheme and host of the request itself. A public URL that is set but not an absolute http(s) URL still refuses every browser, extras included.

That means the web app must be opened at exactly the origin in `SCRIBEWORKS_PUBLIC_URL`, or at one listed in `SCRIBEWORKS_EXTRA_PUBLIC_URLS`. When it isn't, the pages still load but every live connection gets a 403, and screens stop updating by themselves. These setups hit it:

- `src/docker-compose.yml` defaults `SCRIBEWORKS_PUBLIC_URL` to `http://localhost:8080`. Opening the app by the machine's LAN IP, or by any other host name, sends a different `Origin` and is refused. Set `SCRIBEWORKS_PUBLIC_URL` to the address people really type.
- Behind a TLS proxy, browsers send `Origin: https://…`, while the container sees plain `http`. With `SCRIBEWORKS_PUBLIC_URL` unset, the two never match. Set it to the public `https` address, such as `SCRIBEWORKS_PUBLIC_URL=https://scribe.example.com`.
- A proxy that rewrites `Host` breaks the unset case the same way. Keep `Host` (below), or set `SCRIBEWORKS_PUBLIC_URL`.
- A value that isn't an absolute `http` or `https` URL makes every browser connection 403. The server logs a warning naming the value, once.

A path or a trailing slash in `SCRIBEWORKS_PUBLIC_URL` doesn't matter, and nor does a default port written out (`:443` on `https`).

The phone app isn't affected. It connects with its device secret and no cookie, so the origin check lets it through whatever `Origin` React Native sends.

## Behind a reverse proxy

The proxy has to carry all three transports:

- Pass the WebSocket upgrade: the `Upgrade` and `Connection` headers.
- Keep the browser's `Host` header.
- For Server-Sent Events and long polling, don't buffer responses on `/hubs`, and allow requests that stay open: with nginx, `proxy_buffering off;` and a `proxy_read_timeout` of at least 100 seconds.

An nginx example:

```nginx
location /hubs/ {
    proxy_pass http://scribe-works:8080;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_buffering off;
    proxy_read_timeout 100s;
}
```

The phone connects to `/api/app/hubs/live`, so give `/api/app/hubs/` the same settings.

Caddy does all of this by default:

```
scribe.example.com {
    reverse_proxy scribe-works:8080
}
```

### Access logs

A WebSocket can't carry an `Authorization` header, so the phone app sends its device secret in the `access_token` query value on `/api/app/hubs/live`. That value is a credential. ScribeWorks doesn't log query strings, but most proxies do, so remove `access_token` from your proxy's access logs for `/api/app/hubs`, or drop the query string from those lines. With nginx, log `$uri` instead of `$request_uri` for `/api/app/hubs`. With Caddy, delete the `access_token` key with a `query` filter in the log encoder.

### Identity-aware proxies

If a proxy in front of ScribeWorks requires its own login on every request (oauth2-proxy, Cloudflare Access, Pomerium and the like), the phone app's requests never reach the server, because the app carries no proxy login. The phone connects to `/api/app/hubs/live`, and `/api/app/` is already a pass-through path on those proxies, so exempting it as [docs/identity-proxy.md](identity-proxy.md) describes covers live updates there. Behind [Microsoft Entra application proxy](identity-proxy.md#behind-microsoft-entra-application-proxy), live updates do not work yet because the hub still sends the device key as a query parameter and App Proxy pre-authentication blocks that path. The browser's `/hubs` stays behind the proxy.

## More than one instance

Run more than one instance only with all three of these:

- Redis, set through `SCRIBEWORKS_REDIS_URL`.
- A shared PostgreSQL database, set through `SCRIBEWORKS_DB_CONNECTION`. It holds the sign-in keys, so every instance reads people's sessions and a restart signs nobody out ([docs/database.md](database.md)).
- S3-compatible audio storage, set through `SCRIBEWORKS_BLOB_S3_CONNECTION`, so every instance reaches the same audio ([docs/storage.md](storage.md)).

With Redis set, the event queue and the webhook retry schedule also live in Redis, so the instances share them and each event is delivered once ([docs/webhooks.md](webhooks.md)).

`SCRIBEWORKS_REDIS_URL` is a StackExchange.Redis connection string, such as `redis:6379` or `redis.example.com:6380,password=…,ssl=true`. With it set, live updates use Redis for two things:

- The SignalR backplane: an event raised on one instance reaches a person connected to any instance.
- Phone session ends: when a phone's session ends on one instance, every instance closes that phone's connections at once. They go out on the channel `<prefix>:device-session-ended`.

Put the instances behind a load balancer with cookie-based sticky sessions. IP-based affinity is unreliable for phones, which change IP on cellular, so prefer cookies.

Redis channels start with the connection string's `channelPrefix`, or `scribeworks` when it doesn't set one. Give each deployment that shares one Redis its own prefix, such as `redis:6379,channelPrefix=scribeworks-staging`.

Redis pub/sub delivers each message at most once. If a session-end message is lost, or an instance can't reach Redis, the once-a-minute check closes the phone's connection instead. An instance that can't reach Redis when it starts still starts, logs the error, and keeps trying.

### Sticky sessions

The load balancer must send all of one client's requests to the same instance. A SignalR connection starts with a negotiate request, and the connection it sets up lives on the instance that answered it. Server-Sent Events and long polling then make more requests over time, and each must reach that instance. Use cookie-based or IP-based affinity on `/hubs`.

## Known limits

- Signing out in one browser tab doesn't close the live connections of the person's other tabs. The server can't revoke a cookie, so those connections stay open until the cookie they opened with expires, or until the once-a-minute check finds the person rejected or removed. They still get only that person's events.
- More than one instance needs Redis, PostgreSQL and S3 audio first (above).
