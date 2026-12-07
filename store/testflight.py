#!/usr/bin/env python3
"""Sets up TestFlight for the iOS app through the App Store Connect API.

    store/testflight.py [--version M.m.p] [--headline TEXT] [--external]

What it does, in order:
1. Test Information (en-US): store/ios/testflight/en-US/description.txt, the listing's marketing and privacy URLs, and
   the feedback email (TESTFLIGHT_FEEDBACK_EMAIL, else APP_REVIEW_EMAIL).
2. Beta App Review details: the contact (APP_REVIEW_FIRST_NAME, _LAST_NAME, _EMAIL, _PHONE), the sign-in
   (APP_REVIEW_DEMO_USER, _DEMO_PASSWORD) and the listing's review notes.
3. Finds the build. With --version, it finds the newest build of that version and waits until Apple has processed it,
   then sets the build's What to Test text (--headline, a blank line, then store/ios/testflight/en-US/what_to_test.txt).
   Without --version, it uses the newest processed build and leaves its What to Test text alone.
4. The external groups in store/ios/testflight/groups.json. It creates any group that is missing and sets its public
   link on or off. It adds the TESTFLIGHT_TESTERS emails to each group marked "testers" and never removes anyone.
5. With --external, it adds the build to every external group and sends it to Beta App Review, once per build.

The internal group and its testers (App Store Connect users) are left alone. Secrets come from the environment:
ASC_API_KEY_ID, ASC_API_KEY_ISSUER_ID and ASC_API_KEY_P8 (the key file's text) are needed. The others are optional
unless --external needs them. The repository is public and so are its Actions logs, so this script never prints a
tester's email or a contact detail, and on Actions it masks them as well.
"""
import argparse
import base64
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path

API = "https://api.appstoreconnect.apple.com"
LOCALE = "en-US"
DEFAULT_APP_IDENTIFIER = "app.scribeworks.mobile"
TEXT_LIMIT = 4000  # Apple's limit for the beta description, What to Test and review notes
TOKEN_SECONDS = 15 * 60  # Apple refuses a token that lives longer than 20 minutes
TOKEN_REFRESH_SECONDS = 10 * 60
POLL_SECONDS = 30
PAGE_SIZE = 50  # the largest page every list endpoint used here accepts
USER_AGENT = "scribeworks-store/1"
CONTACT = ("APP_REVIEW_FIRST_NAME", "APP_REVIEW_LAST_NAME", "APP_REVIEW_EMAIL", "APP_REVIEW_PHONE")
DEMO = ("APP_REVIEW_DEMO_USER", "APP_REVIEW_DEMO_PASSWORD")
KEY = ("ASC_API_KEY_ID", "ASC_API_KEY_ISSUER_ID", "ASC_API_KEY_P8")
GROUP_KEYS = {"name", "public_link", "testers"}
EMAIL = re.compile(r"^[^@\s,]+@[^@\s,]+\.[^@\s,]+$")


class TestFlightError(Exception):
    pass


class ApiError(TestFlightError):
    def __init__(self, status: int, method: str, path: str, body):
        self.status = status
        errors = body.get("errors") if isinstance(body, dict) else None
        detail = "; ".join(f"{e.get('code', '')}: {e.get('detail') or e.get('title', '')}" for e in errors or [])
        super().__init__(f"{method} {path} answered {status}" + (f" ({detail})" if detail else ""))


# --- signing --------------------------------------------------------------------------------------------------------

def der_to_raw(der: bytes) -> bytes:
    """openssl writes an ECDSA signature as DER (SEQUENCE of two INTEGERs); a JWT wants r and s, 32 bytes each."""
    def length(at: int) -> tuple[int, int]:
        first = der[at]
        if first < 0x80:
            return first, at + 1
        count = first & 0x7F
        return int.from_bytes(der[at + 1:at + 1 + count], "big"), at + 1 + count

    if not der or der[0] != 0x30:
        raise TestFlightError("openssl gave an unexpected signature")
    _, at = length(1)
    parts = []
    for _ in range(2):
        if der[at] != 0x02:
            raise TestFlightError("openssl gave an unexpected signature")
        size, at = length(at + 1)
        value = der[at:at + size].lstrip(b"\x00")
        at += size
        if len(value) > 32:
            raise TestFlightError("openssl gave an unexpected signature")
        parts.append(value.rjust(32, b"\x00"))
    return b"".join(parts)


def openssl_signer(p8: str):
    """Signs with the App Store Connect key through openssl (ES256), so the script needs no Python packages."""
    def sign(data: bytes) -> bytes:
        with tempfile.TemporaryDirectory() as tmp:
            key = Path(tmp) / "key.p8"
            fd = os.open(key, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, "w") as f:
                f.write(p8 if p8.endswith("\n") else p8 + "\n")
            result = subprocess.run(["openssl", "dgst", "-sha256", "-sign", str(key)], input=data,
                                    capture_output=True, check=False)
        if result.returncode != 0:
            raise TestFlightError("openssl could not sign with ASC_API_KEY_P8; is it the .p8 file's text?")
        return der_to_raw(result.stdout)
    return sign


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def make_token(key_id: str, issuer_id: str, sign, now: float) -> str:
    header = {"alg": "ES256", "kid": key_id, "typ": "JWT"}
    payload = {"iss": issuer_id, "iat": int(now), "exp": int(now) + TOKEN_SECONDS, "aud": "appstoreconnect-v1"}
    signing_input = ".".join(_b64url(json.dumps(part, separators=(",", ":")).encode()) for part in (header, payload))
    return f"{signing_input}.{_b64url(sign(signing_input.encode()))}"


# --- HTTP -----------------------------------------------------------------------------------------------------------

def urllib_send(method: str, url: str, headers: dict, body: bytes | None):
    request = urllib.request.Request(url, data=body, method=method, headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            raw = response.read()
            return response.status, json.loads(raw) if raw else None
    except urllib.error.HTTPError as error:
        raw = error.read()
        try:
            return error.code, json.loads(raw) if raw else None
        except ValueError:
            return error.code, None


class Api:
    def __init__(self, token, send=urllib_send, clock=time.time):
        self._token_source, self._send, self._clock = token, send, clock
        self._token, self._token_at = None, 0.0

    def _bearer(self) -> str:
        now = self._clock()
        if self._token is None or now - self._token_at > TOKEN_REFRESH_SECONDS:
            self._token, self._token_at = self._token_source(now), now
        return self._token

    def call(self, method: str, path: str, body=None, params=None, ok=(200, 201, 204)):
        url = path if path.startswith("https://") else API + path
        if params:
            url += "?" + urllib.parse.urlencode(params)
        headers = {"Authorization": f"Bearer {self._bearer()}", "Accept": "application/json", "User-Agent": USER_AGENT}
        data = None
        if body is not None:
            data = json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
        status, parsed = self._send(method, url, headers, data)
        if status not in ok:
            raise ApiError(status, method, urllib.parse.urlsplit(url).path, parsed)
        return status, parsed

    def get(self, path: str, params=None, ok=(200,)):
        return self.call("GET", path, params=params, ok=ok)[1] or {}

    def get_all(self, path: str, params=None) -> list[dict]:
        page = self.get(path, {**(params or {}), "limit": PAGE_SIZE})
        items = list(page.get("data") or [])
        while (page.get("links") or {}).get("next"):
            page = self.get(page["links"]["next"])
            items.extend(page.get("data") or [])
        return items


# --- configuration --------------------------------------------------------------------------------------------------

@dataclass
class Group:
    name: str
    public_link: bool
    testers: bool


@dataclass
class Config:
    description: str
    what_to_test: str
    marketing_url: str
    privacy_url: str
    notes: str
    groups: list[Group]


@dataclass
class Secrets:
    contact: dict[str, str] = field(default_factory=dict)  # attribute name -> value; empty when not set
    demo: dict[str, str] = field(default_factory=dict)
    feedback_email: str = ""
    testers: list[str] = field(default_factory=list)


def _text(path: Path, limit: int | None = TEXT_LIMIT) -> str:
    if not path.is_file():
        raise TestFlightError(f"missing {path}")
    text = path.read_text().strip()
    if not text:
        raise TestFlightError(f"{path} is empty")
    if limit is not None and len(text) > limit:
        raise TestFlightError(f"{path}: {len(text)} characters, limit {limit}")
    return text


def load_config(store: Path) -> Config:
    testflight, listing = store / "ios" / "testflight", store / "ios" / "metadata"
    groups_file = testflight / "groups.json"
    try:
        raw_groups = json.loads(_text(groups_file, None))
    except ValueError as error:
        raise TestFlightError(f"{groups_file} is not JSON: {error}") from error
    if not isinstance(raw_groups, list):
        raise TestFlightError(f"{groups_file} must be a list of groups")
    groups, names = [], set()
    for raw in raw_groups:
        if not isinstance(raw, dict) or set(raw) != GROUP_KEYS:
            raise TestFlightError(f"{groups_file}: each group has exactly the keys {', '.join(sorted(GROUP_KEYS))}")
        name = raw["name"]
        if not isinstance(name, str) or not name.strip():
            raise TestFlightError(f"{groups_file}: a group name must be a non-empty string")
        if not isinstance(raw["public_link"], bool) or not isinstance(raw["testers"], bool):
            raise TestFlightError(f"{groups_file}: public_link and testers are true or false")
        if name.casefold() in names:
            raise TestFlightError(f"{groups_file}: group {name!r} is listed twice")
        names.add(name.casefold())
        groups.append(Group(name, raw["public_link"], raw["testers"]))
    return Config(
        description=_text(testflight / LOCALE / "description.txt"),
        what_to_test=_text(testflight / LOCALE / "what_to_test.txt"),
        marketing_url=_text(listing / LOCALE / "marketing_url.txt", None),
        privacy_url=_text(listing / LOCALE / "privacy_url.txt", None),
        notes=_text(listing / "review_information" / "notes.txt"),
        groups=groups,
    )


def _all_or_none(env, names: tuple[str, ...], label: str) -> dict[str, str]:
    values = {name: env.get(name, "").strip() for name in names}
    missing = [name for name, value in values.items() if not value]
    if len(missing) == len(names):
        return {}
    if missing:
        raise TestFlightError(f"Set all of the App Review {label} secrets or none; missing {', '.join(missing)}")
    return values


def load_secrets(env) -> Secrets:
    contact = _all_or_none(env, CONTACT, "contact")
    demo = _all_or_none(env, DEMO, "sign-in")
    if contact.get("APP_REVIEW_EMAIL") and not EMAIL.match(contact["APP_REVIEW_EMAIL"]):
        raise TestFlightError("APP_REVIEW_EMAIL is not an email address")
    feedback = env.get("TESTFLIGHT_FEEDBACK_EMAIL", "").strip() or contact.get("APP_REVIEW_EMAIL", "")
    if feedback and not EMAIL.match(feedback):
        raise TestFlightError("TESTFLIGHT_FEEDBACK_EMAIL is not an email address")
    testers, seen = [], set()
    for position, entry in enumerate(re.split(r"[\s,;]+", env.get("TESTFLIGHT_TESTERS", "")), start=1):
        if not entry:
            continue
        if not EMAIL.match(entry):
            # The position only: the entry may be someone's email, and the logs are public.
            raise TestFlightError(f"TESTFLIGHT_TESTERS entry {position} is not an email address")
        if entry.casefold() not in seen:
            seen.add(entry.casefold())
            testers.append(entry)
    return Secrets(
        contact={"contactFirstName": contact["APP_REVIEW_FIRST_NAME"], "contactLastName": contact["APP_REVIEW_LAST_NAME"],
                 "contactEmail": contact["APP_REVIEW_EMAIL"], "contactPhone": contact["APP_REVIEW_PHONE"]}
        if contact else {},
        demo={"demoAccountName": demo["APP_REVIEW_DEMO_USER"], "demoAccountPassword": demo["APP_REVIEW_DEMO_PASSWORD"]}
        if demo else {},
        feedback_email=feedback,
        testers=testers,
    )


def mask(secrets: Secrets, env, out) -> None:
    """On Actions, hides every personal value from the logs, in case Apple's error text repeats one."""
    if env.get("GITHUB_ACTIONS") != "true":
        return
    values = [*secrets.contact.values(), *secrets.demo.values(), secrets.feedback_email, *secrets.testers]
    for value in values:
        if value:
            print(f"::add-mask::{value}", file=out)


# --- the steps ------------------------------------------------------------------------------------------------------

def find_app(api: Api, app_identifier: str) -> str:
    apps = api.get("/v1/apps", {"filter[bundleId]": app_identifier, "fields[apps]": "bundleId"}).get("data") or []
    exact = [a for a in apps if a.get("attributes", {}).get("bundleId") == app_identifier]
    if not exact:
        raise TestFlightError(f"no App Store Connect app has bundle id {app_identifier}")
    return exact[0]["id"]


def set_test_information(api: Api, app_id: str, config: Config, secrets: Secrets, log) -> None:
    attributes = {"description": config.description, "marketingUrl": config.marketing_url,
                  "privacyPolicyUrl": config.privacy_url}
    if secrets.feedback_email:
        attributes["feedbackEmail"] = secrets.feedback_email
    else:
        log("::notice::No TESTFLIGHT_FEEDBACK_EMAIL or APP_REVIEW_EMAIL secret, so Test Information has no feedback "
            "email; external testing needs one.")
    existing = [loc for loc in api.get_all(f"/v1/apps/{app_id}/betaAppLocalizations")
                if loc.get("attributes", {}).get("locale") == LOCALE]
    if existing:
        api.call("PATCH", f"/v1/betaAppLocalizations/{existing[0]['id']}",
                 {"data": {"type": "betaAppLocalizations", "id": existing[0]["id"], "attributes": attributes}})
    else:
        api.call("POST", "/v1/betaAppLocalizations",
                 {"data": {"type": "betaAppLocalizations", "attributes": {"locale": LOCALE, **attributes},
                           "relationships": {"app": {"data": {"type": "apps", "id": app_id}}}}})
    log("Test Information set.")


def set_review_details(api: Api, app_id: str, config: Config, secrets: Secrets, log) -> None:
    detail = api.get(f"/v1/apps/{app_id}/betaAppReviewDetail").get("data")
    if not detail:
        raise TestFlightError("App Store Connect has no Beta App Review details record for the app")
    attributes = {"notes": config.notes, **secrets.contact, **secrets.demo}
    if secrets.demo:
        attributes["demoAccountRequired"] = True
    if not secrets.contact:
        log("::notice::No APP_REVIEW_* contact secrets, so the Beta App Review contact is left as it is.")
    if not secrets.demo:
        log("::notice::No APP_REVIEW_DEMO_USER and APP_REVIEW_DEMO_PASSWORD secrets, so the review sign-in is left "
            "as it is.")
    api.call("PATCH", f"/v1/betaAppReviewDetails/{detail['id']}",
             {"data": {"type": "betaAppReviewDetails", "id": detail["id"], "attributes": attributes}})
    log("Beta App Review details set.")


def find_build(api: Api, app_id: str, version: str | None, wait_seconds: float, sleep, clock, log) -> dict:
    params = {"filter[app]": app_id, "sort": "-uploadedDate", "limit": 1,
              "fields[builds]": "version,processingState,uploadedDate"}
    if version is None:
        builds = api.get("/v1/builds", {**params, "filter[processingState]": "VALID"}).get("data") or []
        if not builds:
            raise TestFlightError("TestFlight has no processed build yet")
        return builds[0]
    params["filter[preReleaseVersion.version]"] = version
    started = clock()
    while True:
        builds = api.get("/v1/builds", params).get("data") or []
        state = builds[0]["attributes"].get("processingState") if builds else None
        if state == "VALID":
            return builds[0]
        if state in ("FAILED", "INVALID"):
            raise TestFlightError(f"Apple marked build {version} ({builds[0]['attributes'].get('version')}) {state}")
        if clock() - started >= wait_seconds:
            seen = "never arrived" if not builds else "was still processing"
            raise TestFlightError(f"build {version} {seen} after {int(wait_seconds // 60)} minutes")
        log(f"Waiting for Apple to process build {version}" + ("" if builds else " (not uploaded yet)") + "...")
        sleep(POLL_SECONDS)


def set_what_to_test(api: Api, build_id: str, text: str, log) -> None:
    existing = [loc for loc in api.get_all(f"/v1/builds/{build_id}/betaBuildLocalizations")
                if loc.get("attributes", {}).get("locale") == LOCALE]
    if existing:
        api.call("PATCH", f"/v1/betaBuildLocalizations/{existing[0]['id']}",
                 {"data": {"type": "betaBuildLocalizations", "id": existing[0]["id"], "attributes": {"whatsNew": text}}})
    else:
        api.call("POST", "/v1/betaBuildLocalizations",
                 {"data": {"type": "betaBuildLocalizations", "attributes": {"locale": LOCALE, "whatsNew": text},
                           "relationships": {"build": {"data": {"type": "builds", "id": build_id}}}}})
    log("What to Test set.")


def ensure_groups(api: Api, app_id: str, groups: list[Group], log) -> dict[str, dict]:
    existing = api.get_all(f"/v1/apps/{app_id}/betaGroups",
                           {"fields[betaGroups]": "name,isInternalGroup,publicLinkEnabled"})
    found = {}
    for group in groups:
        same = [g for g in existing if g.get("attributes", {}).get("name", "").casefold() == group.name.casefold()]
        if any(g["attributes"].get("isInternalGroup") for g in same):
            raise TestFlightError(f"{group.name!r} is an internal group in App Store Connect; groups.json lists "
                                  "external groups only")
        if same:
            found[group.name] = same[0]
            continue
        _, created = api.call("POST", "/v1/betaGroups",
                              {"data": {"type": "betaGroups", "attributes": {"name": group.name, "feedbackEnabled": True},
                                        "relationships": {"app": {"data": {"type": "apps", "id": app_id}}}}})
        found[group.name] = created["data"]
        log(f"Created the external group {group.name!r}.")
    return found


def set_public_links(api: Api, groups: list[Group], found: dict[str, dict], log) -> None:
    for group in groups:
        current = found[group.name]
        if bool(current.get("attributes", {}).get("publicLinkEnabled")) == group.public_link:
            continue
        try:
            api.call("PATCH", f"/v1/betaGroups/{current['id']}",
                     {"data": {"type": "betaGroups", "id": current["id"],
                               "attributes": {"publicLinkEnabled": group.public_link}}})
        except ApiError as error:
            # Apple turns a public link on only once the group has a build it may test.
            log(f"::warning::Could not turn the public link of {group.name!r} {'on' if group.public_link else 'off'} "
                f"yet ({error.status}). It is retried on the next run.")
            continue
        # The link itself is not printed: the logs are public, and anyone with it could join.
        log(f"Public link of {group.name!r} turned {'on (copy it from App Store Connect)' if group.public_link else 'off'}.")


def add_testers(api: Api, groups: list[Group], found: dict[str, dict], testers: list[str], log) -> None:
    targets = [g for g in groups if g.testers]
    if testers and not targets:
        log("::warning::TESTFLIGHT_TESTERS is set, but no group in groups.json has \"testers\": true.")
    for group in targets:
        group_id = found[group.name]["id"]
        current = {t.get("attributes", {}).get("email", "").casefold()
                   for t in api.get_all(f"/v1/betaGroups/{group_id}/betaTesters", {"fields[betaTesters]": "email"})}
        added = 0
        for email in testers:
            if email.casefold() in current:
                continue
            try:
                status, _ = api.call("POST", "/v1/betaTesters",
                                     {"data": {"type": "betaTesters", "attributes": {"email": email},
                                               "relationships": {"betaGroups": {"data": [
                                                   {"type": "betaGroups", "id": group_id}]}}}},
                                     ok=(201, 409))
                if status == 409:  # already a tester of the app, in another group: link the existing one
                    found_testers = api.get("/v1/betaTesters", {"filter[email]": email, "fields[betaTesters]": "email"})
                    tester_ids = [t["id"] for t in found_testers.get("data") or []]
                    if not tester_ids:
                        raise TestFlightError(f"adding tester {added + 1} to {group.name!r}: Apple said it exists, "
                                              "but could not find it")
                    api.call("POST", f"/v1/betaGroups/{group_id}/relationships/betaTesters",
                             {"data": [{"type": "betaTesters", "id": tester_ids[0]}]})
            except ApiError as error:
                # Apple's error text can repeat the email; only the status goes in the message.
                raise TestFlightError(f"adding a tester to {group.name!r} failed ({error.status})") from None
            added += 1
        log(f"{group.name!r}: {added} tester(s) added, {len(current)} already there.")


def send_to_external(api: Api, build: dict, groups: list[Group], found: dict[str, dict], log) -> None:
    build_id = build["id"]
    for group in groups:
        api.call("POST", f"/v1/betaGroups/{found[group.name]['id']}/relationships/builds",
                 {"data": [{"type": "builds", "id": build_id}]}, ok=(204, 409))
        log(f"Build added to {group.name!r}.")
    submission = api.get(f"/v1/builds/{build_id}/betaAppReviewSubmission", ok=(200, 404)).get("data")
    if submission:
        state = submission.get("attributes", {}).get("betaReviewState", "submitted")
        log(f"Already sent to Beta App Review ({state}).")
        return
    api.call("POST", "/v1/betaAppReviewSubmissions",
             {"data": {"type": "betaAppReviewSubmissions",
                       "relationships": {"build": {"data": {"type": "builds", "id": build_id}}}}})
    log("Sent to Beta App Review. External testers get the build once Apple approves it.")


def what_to_test(headline: str | None, standing: str) -> str:
    text = f"{headline.strip()}\n\n{standing}" if headline and headline.strip() else standing
    return text if len(text) <= TEXT_LIMIT else text[:TEXT_LIMIT - 1] + "…"


def run(api: Api, config: Config, secrets: Secrets, *, app_identifier: str, version: str | None,
        headline: str | None, external: bool, wait_seconds: float, sleep=time.sleep, clock=time.time,
        log=print) -> list[str]:
    """Returns the lines for the step summary."""
    if external:
        missing = [name for name, ok in (("APP_REVIEW_* contact", secrets.contact),
                                         ("TESTFLIGHT_FEEDBACK_EMAIL (or APP_REVIEW_EMAIL)", secrets.feedback_email),
                                         ("an external group in groups.json", config.groups)) if not ok]
        if missing:
            raise TestFlightError("--external needs " + ", ".join(missing))
    app_id = find_app(api, app_identifier)
    set_test_information(api, app_id, config, secrets, log)
    set_review_details(api, app_id, config, secrets, log)
    build = find_build(api, app_id, version, wait_seconds, sleep, clock, log)
    label = f"{version or 'newest'} (build {build['attributes'].get('version')})"
    log(f"Build {label} is processed.")
    if version is not None:
        set_what_to_test(api, build["id"], what_to_test(headline, config.what_to_test), log)
    found = ensure_groups(api, app_id, config.groups, log)
    add_testers(api, config.groups, found, secrets.testers, log)
    if external:
        send_to_external(api, build, config.groups, found, log)
    set_public_links(api, config.groups, found, log)
    summary = [f"### TestFlight: {label}"]
    if external:
        summary.append(f"Sent to external groups: {', '.join(g.name for g in config.groups)} (Beta App Review).")
    else:
        summary.append("Internal testers only (external not ticked).")
    return summary


def main(argv=None, env=None, out=sys.stdout) -> int:
    env = os.environ if env is None else env
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--version", help="the app version just built; waits for Apple to process it")
    parser.add_argument("--headline", help="first paragraph of What to Test (with --version)")
    parser.add_argument("--external", action="store_true", help="send the build to the external groups")
    parser.add_argument("--wait-minutes", type=float, default=60, help="how long to wait for processing")
    parser.add_argument("--store", type=Path, default=Path(__file__).resolve().parent, help="the store/ folder")
    args = parser.parse_args(argv)

    def log(line: str) -> None:
        print(line, file=out, flush=True)

    try:
        for name in KEY:
            if not env.get(name):
                raise TestFlightError(f"Add the `{name}` repository secret first")
        config = load_config(args.store)
        secrets = load_secrets(env)
        mask(secrets, env, out)
        sign = openssl_signer(env["ASC_API_KEY_P8"])
        api = Api(lambda now: make_token(env["ASC_API_KEY_ID"], env["ASC_API_KEY_ISSUER_ID"], sign, now))
        summary = run(api, config, secrets, app_identifier=env.get("APP_IDENTIFIER") or DEFAULT_APP_IDENTIFIER,
                      version=args.version, headline=args.headline, external=args.external,
                      wait_seconds=args.wait_minutes * 60, log=log)
    except TestFlightError as error:
        print(f"testflight: {error}", file=sys.stderr)
        return 1
    if env.get("GITHUB_STEP_SUMMARY"):
        with open(env["GITHUB_STEP_SUMMARY"], "a") as f:
            f.write("\n".join(summary) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
