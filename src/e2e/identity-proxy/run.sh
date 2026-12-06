#!/usr/bin/env bash
# E1: drives ScribeWorks behind Caddy in header mode and prints PASS or FAIL per journey. Not in CI. See README.md.
# Needs docker, curl, jq, openssl. Everything it creates is named scr10-e1-* and is removed on exit.
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
export COMPOSE_PROJECT_NAME=scr10-e1
export E1_IMAGE="${E1_IMAGE:-scr10-e1-scribeworks}"
export E1_PROXY_PORT="${E1_PROXY_PORT:-18431}"
export E1_DIRECT_PORT="${E1_DIRECT_PORT:-18432}"
PROXY="http://127.0.0.1:$E1_PROXY_PORT"
DIRECT="http://127.0.0.1:$E1_DIRECT_PORT"
WORK="$(mktemp -d)"
FAILS=0
dc() { docker compose -f "$HERE/compose.yml" "$@"; }
cleanup() { [ "${KEEP:-}" = 1 ] || { dc down -v --remove-orphans >/dev/null 2>&1; rm -rf "$WORK"; }; }
trap cleanup EXIT

# code, headers file, body file for one curl call; prints the status code.
req() { curl -s -o "$WORK/body" -D "$WORK/headers" -w '%{http_code}' "$@"; }
body() { cat "$WORK/body"; }
result() { # name, ok(0/1), detail
  if [ "$2" = 0 ]; then echo "PASS  $1"; else echo "FAIL  $1"; FAILS=$((FAILS + 1)); fi
  [ -n "${3:-}" ] && printf '%s\n' "$3" | sed 's/^/      /'
}
wait_ready() {
  for _ in $(seq 1 60); do
    [ "$(curl -s -o /dev/null -w '%{http_code}' "$PROXY/health")" = 200 ] && return 0
    sleep 2
  done
  return 1
}

j1_first_visit() {
  local jar="$WORK/j1.jar" s1 s2 me
  s1=$(req -c "$jar" -u bob:bob-pw "$PROXY/")
  s2=$(req -b "$jar" "$DIRECT/api/me") # cookie only: Caddy would stop it, so go straight to the server
  me=$(body)
  [ "$s1" = 200 ] && [ "$s2" = 200 ] && grep -q . "$jar" \
    && [ "$(jq -r '[.signedIn,.state,.email,.isAdmin]|@csv' <<<"$me")" = 'true,"approved","bob@example.com",false' ]
  result "1 first visit gets a session, /api/me approved (D1)" $? "GET / -> $s1, /api/me -> $s2 $me"
}

j2_options_and_direct_forgery() {
  local s1 o s2 s3 o2
  s1=$(req -u bob:bob-pw "$PROXY/api/auth/options"); o=$(body)
  s2=$(req -H 'X-Forwarded-Email: mallory@example.com' -H 'X-Forwarded-User: Mallory' "$DIRECT/api/recordings")
  s3=$(req -H 'X-Forwarded-Email: mallory@example.com' "$DIRECT/api/auth/options"); o2=$(body)
  [ "$s1" = 200 ] && [ "$(jq -r '[.mode,.proxy.name]|@csv' <<<"$o")" = '"proxy","Test sign-in"' ] \
    && [ "$s2" = 401 ] && [ "$s3" = 200 ] && [ "$(jq -r '.proxy.refused' <<<"$o2")" = no_identity ]
  result "2 options say proxy + name; direct forged header is 401 and refused no_identity (S16)" $? \
    "via proxy: $s1 $o"$'\n'"direct /api/recordings forged: $s2"$'\n'"direct /api/auth/options forged: $s3 $o2"
}

j2b_passthrough_forgery() {
  local out="" ok=0 s
  for p in /health /Health /health/x /api/app/me /API/APP/me /api/app/recordings /api/hooks/fetch/x; do
    s=$(req -H 'X-Forwarded-Email: mallory@example.com' -H 'X-Forwarded-User: Mallory' "$PROXY$p")
    out+="$p -> $s set-cookie=$(grep -ci '^set-cookie' "$WORK/headers")"$'\n'
    grep -qi '^set-cookie' "$WORK/headers" && ok=1
    case "$p" in /api/app/*|/API/APP/*) [ "$s" = 401 ] || ok=1 ;; esac
  done
  # The forged person must not exist, with or without a session.
  s=$(req -u alice:alice-pw "$PROXY/api/people"); grep -qi mallory "$WORK/body" && ok=1
  out+="/api/people lists mallory: $(grep -ci mallory "$WORK/body")"
  result "2b forged email header on pass-through paths never signs anyone in (SCR-535)" $ok "$out"
}

j2c_trusted_peer_negative_control() {
  # From Caddy's own container (the one trusted address) send the forged header with no proxy in between. On a pass-through
  # path ScribeWorks must still ignore it (C2); on a protected path it is accepted, which proves the control works.
  local ok=0 out="" cid hdr='X-Forwarded-Email: mallory@example.com' r
  cid=$(dc ps -q caddy)
  r=$(docker exec "$cid" wget -q -O - --header "$hdr" http://scribeworks:8080/api/me 2>&1); out+="control /api/me from trusted peer: $r"$'\n'
  jq -e '.email=="mallory@example.com"' <<<"$r" >/dev/null || ok=1
  for p in /api/app/me /health /api/app/auth/options; do
    r=$(docker exec "$cid" wget -S -q -O - --header "$hdr" http://scribeworks:8080$p 2>&1 | grep -ci 'set-cookie\|mallory'); out+="$p from trusted peer, set-cookie or mallory lines: $r"$'\n'
    [ "$r" = 0 ] || ok=1
  done
  result "2c trusted peer sends the forged header straight to pass-through paths: ignored (control: /api/me accepts it)" $ok "$out"
}

j3_admin_check() {
  local jar="$WORK/j3.jar" s1 c1 s2 c2 cookie
  s1=$(req -c "$jar" -u alice:alice-pw "$PROXY/api/admin/sign-in/check"); c1=$(body)
  s2=$(req -b "$jar" -H 'X-Forwarded-Email: alice@example.com' "$DIRECT/api/admin/sign-in/check"); c2=$(body)
  [ "$s1" = 200 ] && [ "$(jq -r '[.checks[]|select(.outcome=="failed")]|length' <<<"$c1")" = 0 ] \
    && jq -e '.cameFromTrusted==true' <<<"$c1" >/dev/null \
    && [ "$s2" = 200 ] && [ "$(jq -r '.checks[]|select(.name=="peer")|.outcome' <<<"$c2")" = failed ] \
    && jq -e '.cameFromTrusted==false' <<<"$c2" >/dev/null
  result "3 admin check passes through the proxy; directly with a cookie it fails on peer (W16)" $? \
    "via proxy: $s1 $c1"$'\n'"direct+cookie: $s2 $c2"
}

b64url() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }
j4_phone() {
  local jar="$WORK/j4.jar" verifier challenge s code ex secret ok=0 out=""
  verifier=$(openssl rand 48 | b64url)
  challenge=$(printf '%s' "$verifier" | openssl dgst -sha256 -binary | b64url)
  s=$(req -c "$jar" -u alice:alice-pw -H 'content-type: application/json' \
    -d "{\"challenge\":\"$challenge\",\"state\":\"Zm9vYmFyYmF6cXV4\",\"deviceName\":\"E1 phone\"}" "$PROXY/api/auth/device-sessions/codes")
  code=$(body | jq -r '.openAppUrl' | sed -n 's/.*[?&]code=\([^&]*\).*/\1/p')
  out+="mint through proxy: $s (code length ${#code})"$'\n'
  [ "$s" = 200 ] && [ -n "$code" ] || ok=1
  s=$(req -H 'content-type: application/json' -d "{\"code\":\"$code\",\"verifier\":\"$verifier\"}" "$PROXY/api/app/auth/device-sessions/exchange")
  secret=$(body | jq -r '.secret // empty'); out+="exchange with no proxy credentials: $s (key length ${#secret})"$'\n'
  [ "$s" = 201 ] && [ -n "$secret" ] || ok=1
  for p in /api/app/me /api/app/recordings /api/app/hubs/live/negotiate?negotiateVersion=1; do
    local m=GET; case "$p" in *negotiate*) m=POST ;; esac
    s=$(req -X $m -H "Authorization: Bearer $secret" "$PROXY$p"); out+="$m $p with key alone: $s $(body | head -c 160)"$'\n'
    [ "$s" = 200 ] || ok=1
  done
  s=$(req -H "Authorization: Bearer $secret" -H 'X-Forwarded-Email: mallory@example.com' "$PROXY/api/app/me")
  out+="/api/app/me with key + forged header: $s $(body | head -c 160)"$'\n'
  [ "$s" = 200 ] && [ "$(body | jq -r .email)" = alice@example.com ] || ok=1
  s=$(req -H "Authorization: Bearer $secret" "$PROXY/api/me"); out+="/api/me with key, no proxy credentials: $s (Caddy must stop it)"$'\n'
  [ "$s" = 401 ] && grep -qi '^www-authenticate: basic' "$WORK/headers" || ok=1
  s=$(req -H "Authorization: Bearer wrong" "$PROXY/api/app/auth/options"); out+="/api/app/auth/options (anonymous, junk bearer): $s"
  result "4 phone: mint, exchange with no proxy credentials, key-only calls, /api/me stopped by Caddy" $ok "$out"
}

j5_second_user_replaces_session() {
  local jar="$WORK/j5.jar" a b c
  req -c "$jar" -b "$jar" -u alice:alice-pw "$PROXY/api/me" >/dev/null; a=$(body | jq -r .email)
  req -c "$jar" -b "$jar" -u bob:bob-pw "$PROXY/api/me" >/dev/null; b=$(body | jq -r .email)
  req -b "$jar" "$DIRECT/api/me" >/dev/null; c=$(body | jq -r .email) # cookie alone, straight to the server
  [ "$a" = alice@example.com ] && [ "$b" = bob@example.com ] && [ "$c" = bob@example.com ]
  result "5 a second user on the same cookie jar replaces the session (S19)" $? "alice then bob then cookie alone: $a, $b, $c"
}

j6_require_approval() {
  local jar="$WORK/j6.jar" s me
  E1_REQUIRE_APPROVAL=true dc up -d --no-deps scribeworks >/dev/null 2>&1; wait_ready || { result "6 restart" 1 "did not come back"; return; }
  s=$(req -c "$jar" -u carol:carol-pw "$PROXY/api/me"); me=$(body)
  [ "$s" = 200 ] && [ "$(jq -r '[.signedIn,.state]|@csv' <<<"$me")" = 'true,"pending"' ]
  result "6 REQUIRE_APPROVAL=true: a new user is pending" $? "$s $me"
}

command -v jq >/dev/null && command -v openssl >/dev/null || { echo "needs jq and openssl"; exit 2; }
docker image inspect "$E1_IMAGE" >/dev/null 2>&1 || docker build -t "$E1_IMAGE" "$HERE/../.." || exit 2
dc up -d >/dev/null || exit 2
wait_ready || { echo "FAIL  server did not become healthy"; dc logs --tail 40; exit 1; }
j1_first_visit; j2_options_and_direct_forgery; j2b_passthrough_forgery; j2c_trusted_peer_negative_control; j3_admin_check; j4_phone; j5_second_user_replaces_session; j6_require_approval
echo; echo "$FAILS journey(s) failed"; exit $((FAILS > 0))
