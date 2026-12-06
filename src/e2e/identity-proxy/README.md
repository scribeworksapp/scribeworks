# E1: identity proxy, header mode, behind Caddy

Runs the built ScribeWorks image behind Caddy and drives the SCR-10 journeys over HTTP. It is a manual check, not part of CI.

- `compose.yml`: ScribeWorks and Caddy on one network (`10.231.77.0/24`). `SCRIBEWORKS_TRUSTED_PROXIES` is Caddy's address only.
- `Caddyfile`: strips `X-Forwarded-Email` and `X-Forwarded-User` on every route, lets the pass-through paths of
  `docs/identity-proxy.md` straight through, and puts `basic_auth` (alice, bob, carol, test passwords in the file) in front of the rest.
- `run.sh`: one function per journey, each prints PASS or FAIL with the raw output. Exit status is the number of failures (0 or 1).

```sh
# needs docker, curl, jq, openssl
src/e2e/identity-proxy/run.sh
```

It builds `scr10-e1-scribeworks` from `src/Dockerfile` if the image is missing (`E1_IMAGE` names another). The proxy is on
`127.0.0.1:18431` and the server directly on `127.0.0.1:18432` (`E1_PROXY_PORT`, `E1_DIRECT_PORT`). Containers, network and
volume are named `scr10-e1-*` and removed on exit; `KEEP=1` leaves them up.
