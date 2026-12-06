import base64
import io
import json
import shutil
import subprocess
import tempfile
import unittest
import urllib.parse
from pathlib import Path

import listing_support  # noqa: F401  (puts store/ on sys.path)
import testflight

STORE = Path(__file__).resolve().parents[1]
APP_ID = "6840513980"
CONTACT = {"APP_REVIEW_FIRST_NAME": "Ada", "APP_REVIEW_LAST_NAME": "Lovelace", "APP_REVIEW_EMAIL": "ada@example.com",
           "APP_REVIEW_PHONE": "+44 20 7946 0000"}
DEMO = {"APP_REVIEW_DEMO_USER": "review@example.com", "APP_REVIEW_DEMO_PASSWORD": "s3cret"}


class FakeAsc:
    """An in-memory App Store Connect with the endpoints testflight.py uses. Records every write."""

    def __init__(self):
        self.writes = []
        self.localizations = []  # betaAppLocalizations
        self.review = {"id": APP_ID, "attributes": {}}
        self.builds = []  # newest first: {"id", "attributes": {"version", "processingState"}, "pre": "M.m.p"}
        self.build_localizations = {}  # build id -> list
        self.groups = [{"id": "g-internal", "attributes": {"name": "Team (Expo)", "isInternalGroup": True}}]
        self.group_testers = {}  # group id -> [tester ids]
        self.testers = {}  # tester id -> email
        self.group_builds = {}
        self.submissions = {}  # build id -> submission
        self.on_build_poll = None
        self.fail = {}  # (method, path) -> status

    def send(self, method, url, headers, body):
        assert headers["Authorization"].startswith("Bearer ")
        parts = urllib.parse.urlsplit(url)
        path, query = parts.path, dict(urllib.parse.parse_qsl(parts.query))
        data = json.loads(body) if body else None
        if (method, path) in self.fail:
            return self.fail[(method, path)], {"errors": [{"code": "STATE_ERROR", "detail": "refused"}]}
        if method != "GET":
            self.writes.append((method, path, data))
        return self.route(method, path, query, data)

    def route(self, method, path, query, data):
        if (method, path) == ("GET", "/v1/apps"):
            hit = query.get("filter[bundleId]") == "app.scribeworks.mobile"
            return 200, {"data": [{"id": APP_ID, "attributes": {"bundleId": "app.scribeworks.mobile"}}] if hit else []}
        if (method, path) == ("GET", f"/v1/apps/{APP_ID}/betaAppLocalizations"):
            return 200, {"data": self.localizations}
        if (method, path) == ("POST", "/v1/betaAppLocalizations"):
            item = {"id": f"loc-{len(self.localizations)}", "attributes": data["data"]["attributes"]}
            self.localizations.append(item)
            return 201, {"data": item}
        if method == "PATCH" and path.startswith("/v1/betaAppLocalizations/"):
            item = next(x for x in self.localizations if x["id"] == path.rsplit("/", 1)[1])
            item["attributes"].update(data["data"]["attributes"])
            return 200, {"data": item}
        if (method, path) == ("GET", f"/v1/apps/{APP_ID}/betaAppReviewDetail"):
            return 200, {"data": self.review}
        if (method, path) == ("PATCH", f"/v1/betaAppReviewDetails/{APP_ID}"):
            self.review["attributes"].update(data["data"]["attributes"])
            return 200, {"data": self.review}
        if (method, path) == ("GET", "/v1/builds"):
            if self.on_build_poll:
                self.on_build_poll()
            builds = [b for b in self.builds if "filter[preReleaseVersion.version]" not in query
                      or b["pre"] == query["filter[preReleaseVersion.version]"]]
            if "filter[processingState]" in query:
                builds = [b for b in builds if b["attributes"]["processingState"] == query["filter[processingState]"]]
            return 200, {"data": builds[:1]}
        if path.startswith("/v1/builds/") and path.endswith("/betaBuildLocalizations"):
            return 200, {"data": self.build_localizations.get(path.split("/")[3], [])}
        if (method, path) == ("POST", "/v1/betaBuildLocalizations"):
            build_id = data["data"]["relationships"]["build"]["data"]["id"]
            item = {"id": f"bl-{build_id}", "attributes": data["data"]["attributes"]}
            self.build_localizations.setdefault(build_id, []).append(item)
            return 201, {"data": item}
        if method == "PATCH" and path.startswith("/v1/betaBuildLocalizations/"):
            for items in self.build_localizations.values():
                for item in items:
                    if item["id"] == path.rsplit("/", 1)[1]:
                        item["attributes"].update(data["data"]["attributes"])
            return 200, {}
        if (method, path) == ("GET", f"/v1/apps/{APP_ID}/betaGroups"):
            return 200, {"data": self.groups}
        if (method, path) == ("POST", "/v1/betaGroups"):
            item = {"id": f"g-{len(self.groups)}", "attributes": {**data["data"]["attributes"], "isInternalGroup": False,
                                                                 "publicLinkEnabled": False}}
            self.groups.append(item)
            return 201, {"data": item}
        if method == "PATCH" and path.startswith("/v1/betaGroups/"):
            group = next(g for g in self.groups if g["id"] == path.rsplit("/", 1)[1])
            group["attributes"].update(data["data"]["attributes"])
            return 200, {"data": group}
        if method == "GET" and path.startswith("/v1/betaGroups/") and path.endswith("/betaTesters"):
            ids = self.group_testers.get(path.split("/")[3], [])
            return 200, {"data": [{"id": i, "attributes": {"email": self.testers[i]}} for i in ids]}
        if (method, path) == ("POST", "/v1/betaTesters"):
            email = data["data"]["attributes"]["email"]
            group_id = data["data"]["relationships"]["betaGroups"]["data"][0]["id"]
            if email in self.testers.values():
                return 409, {"errors": [{"code": "ENTITY_ERROR", "detail": f"{email} already exists"}]}
            tester_id = f"t-{len(self.testers)}"
            self.testers[tester_id] = email
            self.group_testers.setdefault(group_id, []).append(tester_id)
            return 201, {"data": {"id": tester_id}}
        if (method, path) == ("GET", "/v1/betaTesters"):
            ids = [i for i, e in self.testers.items() if e == query["filter[email]"]]
            return 200, {"data": [{"id": i} for i in ids]}
        if method == "POST" and path.endswith("/relationships/betaTesters"):
            self.group_testers.setdefault(path.split("/")[3], []).extend(d["id"] for d in data["data"])
            return 204, None
        if method == "POST" and path.endswith("/relationships/builds"):
            self.group_builds.setdefault(path.split("/")[3], []).extend(d["id"] for d in data["data"])
            return 204, None
        if path.startswith("/v1/builds/") and path.endswith("/betaAppReviewSubmission"):
            return 200, {"data": self.submissions.get(path.split("/")[3])}
        if (method, path) == ("POST", "/v1/betaAppReviewSubmissions"):
            build_id = data["data"]["relationships"]["build"]["data"]["id"]
            self.submissions[build_id] = {"id": f"s-{build_id}", "attributes": {"betaReviewState": "WAITING_FOR_REVIEW"}}
            return 201, {"data": self.submissions[build_id]}
        raise AssertionError(f"unexpected call {method} {path}")


def build(build_id, pre, number, state="VALID"):
    return {"id": build_id, "pre": pre, "attributes": {"version": number, "processingState": state}}


class Clock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now

    def sleep(self, seconds):
        self.now += seconds


class TestFlightRunTests(unittest.TestCase):
    def setUp(self):
        self.asc = FakeAsc()
        self.clock = Clock()
        self.api = testflight.Api(lambda now: "token", send=self.asc.send, clock=self.clock)
        self.config = testflight.load_config(STORE)
        self.lines = []

    def run_flow(self, env=None, version="0.0.15", headline="SW-1: Faster captions", external=False, wait=600):
        secrets = testflight.load_secrets(env if env is not None else {**CONTACT, **DEMO,
                                                                       "TESTFLIGHT_TESTERS": "friend@example.com"})
        return testflight.run(self.api, self.config, secrets, app_identifier="app.scribeworks.mobile", version=version,
                              headline=headline, external=external, wait_seconds=wait, sleep=self.clock.sleep,
                              clock=self.clock, log=self.lines.append)

    def test_run_sets_test_information_review_details_and_what_to_test(self):
        self.asc.builds = [build("b15", "0.0.15", "2")]
        self.run_flow()
        (loc,) = self.asc.localizations
        self.assertEqual("en-US", loc["attributes"]["locale"])
        self.assertEqual(self.config.description, loc["attributes"]["description"])
        self.assertEqual("ada@example.com", loc["attributes"]["feedbackEmail"])
        self.assertEqual("https://scribeworks.app/privacy", loc["attributes"]["privacyPolicyUrl"])
        review = self.asc.review["attributes"]
        self.assertEqual(("Ada", "Lovelace", "+44 20 7946 0000"),
                         (review["contactFirstName"], review["contactLastName"], review["contactPhone"]))
        self.assertEqual(("review@example.com", "s3cret", True),
                         (review["demoAccountName"], review["demoAccountPassword"], review["demoAccountRequired"]))
        self.assertEqual(self.config.notes, review["notes"])
        (what,) = self.asc.build_localizations["b15"]
        self.assertTrue(what["attributes"]["whatsNew"].startswith("SW-1: Faster captions\n\n"))
        self.assertTrue(what["attributes"]["whatsNew"].endswith(self.config.what_to_test))

    def test_a_second_run_updates_rather_than_creates(self):
        self.asc.builds = [build("b15", "0.0.15", "2")]
        self.run_flow()
        self.run_flow(headline="Second")
        self.assertEqual(1, len(self.asc.localizations))
        self.assertEqual(1, len(self.asc.build_localizations["b15"]))
        self.assertTrue(self.asc.build_localizations["b15"][0]["attributes"]["whatsNew"].startswith("Second"))
        self.assertEqual(2, len(self.asc.groups))

    def test_run_waits_for_processing(self):
        self.asc.builds = []
        polls = []

        def arrive():
            polls.append(self.clock.now)
            if len(polls) == 2:
                self.asc.builds = [build("b15", "0.0.15", "2", "PROCESSING")]
            if len(polls) == 4:
                self.asc.builds[0]["attributes"]["processingState"] = "VALID"
        self.asc.on_build_poll = arrive
        self.run_flow()
        self.assertEqual(4, len(polls))
        self.assertEqual(testflight.POLL_SECONDS * 3, self.clock.now - polls[0])
        self.assertIn("b15", self.asc.build_localizations)

    def test_run_gives_up_after_the_wait(self):
        self.asc.builds = [build("b15", "0.0.15", "2", "PROCESSING")]
        with self.assertRaisesRegex(testflight.TestFlightError, "still processing after 10 minutes"):
            self.run_flow(wait=600)
        self.assertEqual([], self.asc.build_localizations.get("b15", []))

    def test_run_stops_on_a_failed_build(self):
        self.asc.builds = [build("b15", "0.0.15", "2", "INVALID")]
        with self.assertRaisesRegex(testflight.TestFlightError, "INVALID"):
            self.run_flow()

    def test_without_a_version_it_uses_the_newest_processed_build_and_keeps_its_what_to_test(self):
        self.asc.builds = [build("b16", "0.0.16", "3", "PROCESSING"), build("b15", "0.0.15", "2")]
        self.run_flow(version=None, external=True)
        self.assertEqual({}, self.asc.build_localizations)
        self.assertIn("b15", self.asc.submissions)

    def test_groups_are_created_and_testers_added_once(self):
        self.asc.builds = [build("b15", "0.0.15", "2")]
        env = {**CONTACT, "TESTFLIGHT_TESTERS": "friend@example.com, Friend@example.com\nother@example.org"}
        self.run_flow(env)
        self.run_flow(env)
        friends = next(g for g in self.asc.groups if g["attributes"]["name"] == "Friends")
        self.assertFalse(friends["attributes"]["isInternalGroup"])
        self.assertEqual(["friend@example.com", "other@example.org"],
                         [self.asc.testers[i] for i in self.asc.group_testers[friends["id"]]])
        self.assertEqual([], self.asc.group_testers.get("g-internal", []))
        self.assertEqual([], self.asc.group_builds.get(friends["id"], []))  # not external
        self.assertEqual({}, self.asc.submissions)

    def test_a_tester_of_another_group_is_linked_not_created(self):
        self.asc.builds = [build("b15", "0.0.15", "2")]
        self.asc.testers["t-old"] = "friend@example.com"
        self.run_flow()
        friends = next(g for g in self.asc.groups if g["attributes"]["name"] == "Friends")
        self.assertEqual(["t-old"], self.asc.group_testers[friends["id"]])

    def test_tester_errors_and_logs_never_name_an_email(self):
        self.asc.builds = [build("b15", "0.0.15", "2")]
        self.asc.fail[("POST", "/v1/betaTesters")] = 422
        with self.assertRaises(testflight.TestFlightError) as raised:
            self.run_flow()
        self.assertNotIn("friend@example.com", str(raised.exception))
        self.assertNotIn("@", "\n".join(self.lines))

    def test_external_adds_the_build_and_submits_it_once(self):
        self.asc.builds = [build("b15", "0.0.15", "2")]
        self.run_flow(external=True)
        self.run_flow(external=True)
        friends = next(g for g in self.asc.groups if g["attributes"]["name"] == "Friends")
        self.assertIn("b15", self.asc.group_builds[friends["id"]])
        submits = [w for w in self.asc.writes if w[1] == "/v1/betaAppReviewSubmissions"]
        self.assertEqual(1, len(submits))
        self.assertIn("Already sent to Beta App Review (WAITING_FOR_REVIEW).", self.lines)

    def test_external_needs_the_contact_and_feedback_email_before_any_write(self):
        self.asc.builds = [build("b15", "0.0.15", "2")]
        with self.assertRaisesRegex(testflight.TestFlightError, "APP_REVIEW_\\* contact"):
            self.run_flow({"TESTFLIGHT_TESTERS": "friend@example.com"}, external=True)
        self.assertEqual([], self.asc.writes)

    def test_without_secrets_it_leaves_contact_and_sign_in_alone(self):
        self.asc.builds = [build("b15", "0.0.15", "2")]
        self.asc.review["attributes"] = {"contactFirstName": "Set by hand"}
        self.run_flow({})
        self.assertEqual("Set by hand", self.asc.review["attributes"]["contactFirstName"])
        self.assertNotIn("demoAccountRequired", self.asc.review["attributes"])
        self.assertNotIn("feedbackEmail", self.asc.localizations[0]["attributes"])

    def test_public_link_follows_groups_json_and_a_refusal_only_warns(self):
        self.asc.builds = [build("b15", "0.0.15", "2")]
        self.config.groups[0].public_link = True
        self.asc.groups.append({"id": "g-friends", "attributes": {"name": "Friends", "isInternalGroup": False,
                                                                  "publicLinkEnabled": False}})
        self.asc.fail[("PATCH", "/v1/betaGroups/g-friends")] = 409
        self.run_flow()
        self.assertTrue(any(line.startswith("::warning::Could not turn the public link") for line in self.lines))
        del self.asc.fail[("PATCH", "/v1/betaGroups/g-friends")]
        self.run_flow()
        self.assertTrue(self.asc.groups[-1]["attributes"]["publicLinkEnabled"])

    def test_an_internal_group_in_groups_json_is_refused(self):
        self.asc.builds = [build("b15", "0.0.15", "2")]
        self.config.groups[0].name = "team (expo)"
        with self.assertRaisesRegex(testflight.TestFlightError, "internal group"):
            self.run_flow()

    def test_api_refreshes_its_token(self):
        tokens = []
        api = testflight.Api(lambda now: tokens.append(now) or f"t{len(tokens)}", send=self.asc.send, clock=self.clock)
        api.get("/v1/apps")
        self.clock.sleep(testflight.TOKEN_REFRESH_SECONDS - 1)
        api.get("/v1/apps")
        self.clock.sleep(2)
        api.get("/v1/apps")
        self.assertEqual(2, len(tokens))


class SecretsAndConfigTests(unittest.TestCase):
    def test_partial_contact_or_sign_in_is_refused(self):
        for env in ({"APP_REVIEW_FIRST_NAME": "Ada"}, {"APP_REVIEW_DEMO_USER": "x@example.com"}):
            with self.subTest(env=env), self.assertRaisesRegex(testflight.TestFlightError, "or none; missing"):
                testflight.load_secrets(env)

    def test_a_bad_tester_is_named_by_position_only(self):
        with self.assertRaises(testflight.TestFlightError) as raised:
            testflight.load_secrets({"TESTFLIGHT_TESTERS": "ok@example.com, not-an-email"})
        self.assertIn("entry 2", str(raised.exception))
        self.assertNotIn("not-an-email", str(raised.exception))

    def test_feedback_email_falls_back_to_the_contact(self):
        self.assertEqual("ada@example.com", testflight.load_secrets(CONTACT).feedback_email)
        self.assertEqual("fb@example.com",
                         testflight.load_secrets({**CONTACT, "TESTFLIGHT_FEEDBACK_EMAIL": "fb@example.com"}).feedback_email)

    def test_mask_hides_every_personal_value_on_actions(self):
        secrets = testflight.load_secrets({**CONTACT, **DEMO, "TESTFLIGHT_TESTERS": "friend@example.com"})
        out = io.StringIO()
        testflight.mask(secrets, {"GITHUB_ACTIONS": "true"}, out)
        masked = {line.removeprefix("::add-mask::") for line in out.getvalue().splitlines()}
        self.assertTrue({"Ada", "ada@example.com", "s3cret", "friend@example.com", "+44 20 7946 0000"} <= masked)
        quiet = io.StringIO()
        testflight.mask(secrets, {}, quiet)
        self.assertEqual("", quiet.getvalue())

    def test_the_committed_testflight_files_load(self):
        config = testflight.load_config(STORE)
        self.assertEqual(["Friends"], [g.name for g in config.groups])
        self.assertLessEqual(len(testflight.what_to_test("x" * 200, config.what_to_test)), testflight.TEXT_LIMIT)

    def test_groups_json_is_checked(self):
        bad = ('{"name": "Friends"}', '[{"name": "Friends", "public_link": true}]',
               '[{"name": "", "public_link": true, "testers": true}]',
               '[{"name": "A", "public_link": "yes", "testers": true}]',
               '[{"name": "A", "public_link": true, "testers": true}, {"name": "a", "public_link": true, "testers": false}]')
        for text in bad:
            with self.subTest(text=text), tempfile.TemporaryDirectory() as tmp:
                store = Path(tmp) / "store"
                shutil.copytree(STORE / "ios", store / "ios")
                (store / "ios" / "testflight" / "groups.json").write_text(text)
                with self.assertRaises(testflight.TestFlightError):
                    testflight.load_config(store)

    def test_what_to_test_is_cut_to_apples_limit(self):
        text = testflight.what_to_test("h" * 5000, "standing")
        self.assertEqual(testflight.TEXT_LIMIT, len(text))

    def test_main_names_a_missing_key_secret(self):
        result = subprocess.run(["python3", "-I", str(STORE / "testflight.py")], env={"PATH": "/usr/bin:/bin"},
                                capture_output=True, text=True, check=False)
        self.assertEqual(1, result.returncode)
        self.assertIn("Add the `ASC_API_KEY_ID` repository secret first", result.stderr)


@unittest.skipUnless(shutil.which("openssl"), "needs openssl")
class SigningTests(unittest.TestCase):
    def test_token_is_es256_and_verifies_with_the_key(self):
        with tempfile.TemporaryDirectory() as tmp:
            key, pub = Path(tmp) / "key.p8", Path(tmp) / "key.pub"
            subprocess.run(["openssl", "genpkey", "-algorithm", "EC", "-pkeyopt", "ec_paramgen_curve:P-256",
                            "-out", str(key)], check=True, capture_output=True)
            subprocess.run(["openssl", "pkey", "-in", str(key), "-pubout", "-out", str(pub)], check=True,
                           capture_output=True)
            token = testflight.make_token("KEY123", "issuer-1", testflight.openssl_signer(key.read_text()), 1_700_000_000)
            head, body, signature = token.split(".")
            pad = lambda s: s + "=" * (-len(s) % 4)  # noqa: E731
            self.assertEqual({"alg": "ES256", "kid": "KEY123", "typ": "JWT"},
                             json.loads(base64.urlsafe_b64decode(pad(head))))
            claims = json.loads(base64.urlsafe_b64decode(pad(body)))
            self.assertEqual(("issuer-1", "appstoreconnect-v1"), (claims["iss"], claims["aud"]))
            self.assertLessEqual(claims["exp"] - claims["iat"], 20 * 60)
            raw = base64.urlsafe_b64decode(pad(signature))
            self.assertEqual(64, len(raw))
            der = Path(tmp) / "sig.der"
            der.write_bytes(raw_to_der(raw))
            verified = subprocess.run(["openssl", "dgst", "-sha256", "-verify", str(pub), "-signature", str(der)],
                                      input=f"{head}.{body}".encode(), capture_output=True, check=False)
            self.assertEqual(0, verified.returncode, verified.stderr)

    def test_der_to_raw_pads_short_integers(self):
        der = bytes([0x30, 0x08, 0x02, 0x02, 0x00, 0x81, 0x02, 0x02, 0x01, 0x02])
        raw = testflight.der_to_raw(der)
        self.assertEqual(b"\x00" * 31 + b"\x81" + b"\x00" * 30 + b"\x01\x02", raw)

    def test_a_bad_key_says_so_without_printing_it(self):
        with self.assertRaises(testflight.TestFlightError) as raised:
            testflight.openssl_signer("not a key")(b"data")
        self.assertNotIn("not a key", str(raised.exception))


def raw_to_der(raw: bytes) -> bytes:
    def integer(value: bytes) -> bytes:
        value = value.lstrip(b"\x00") or b"\x00"
        if value[0] & 0x80:
            value = b"\x00" + value
        return bytes([0x02, len(value)]) + value
    body = integer(raw[:32]) + integer(raw[32:])
    return bytes([0x30, len(body)]) + body


if __name__ == "__main__":
    unittest.main()
