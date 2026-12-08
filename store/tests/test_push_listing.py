import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path

import listing_support

FAKE_BUNDLE = """#!/usr/bin/env python3
import json, os, sys
args = sys.argv[1:]
record = {"args": args, "gemfile": os.environ.get("BUNDLE_GEMFILE"), "dirs": {}}
for flag in ("--metadata_path", "--screenshots_path"):
    if flag in args:
        path = args[args.index(flag) + 1]
        record["dirs"][flag] = os.path.isdir(path)
        record.setdefault("files", {})[flag] = sorted(
            os.path.relpath(os.path.join(root, name), path)
            for root, _, names in os.walk(path) for name in names if name.endswith(".png"))
if "--metadata_path" in args:
    review = os.path.join(args[args.index("--metadata_path") + 1], "review_information")
    if os.path.isdir(review):
        record["review"] = {name: open(os.path.join(review, name)).read() for name in sorted(os.listdir(review))}
        record["review_modes"] = {name: oct(os.stat(os.path.join(review, name)).st_mode & 0o777)
                                  for name in sorted(os.listdir(review)) if name != "notes.txt"}
for flag in ("--json_key", "--api_key_path"):
    if flag in args:
        record.setdefault("key_modes", {})[flag] = oct(os.stat(args[args.index(flag) + 1]).st_mode & 0o777)
if "--json_key" in args:
    record["json_key"] = open(args[args.index("--json_key") + 1]).read()
if "--api_key_path" in args:
    record["api_key"] = json.load(open(args[args.index("--api_key_path") + 1]))
with open(os.environ["FAKE_BUNDLE_LOG"], "a") as log:
    log.write(json.dumps(record) + "\\n")
if args[2:4] == ["run", "google_play_track_version_codes"]:
    print("[04:12:12]: \\x1b[32mResult: [" + os.environ.get("FAKE_VERSION_CODES", "") + "]\\x1b[0m")
"""

SECRETS = {
    "APP_VERSION": "1.2.3",  # not a secret; iOS push requires it
    "ASC_API_KEY_ID": "KEYID",
    "ASC_API_KEY_ISSUER_ID": "ISSUER",
    "ASC_API_KEY_P8": "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----",
    "GOOGLE_PLAY_SERVICE_ACCOUNT_JSON": '{"type": "service_account"}',
}


class PushListingTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name)
        self.store = listing_support.make_store(root)
        bin_dir = root / "bin"
        bin_dir.mkdir()
        bundle = bin_dir / "bundle"
        bundle.write_text(FAKE_BUNDLE)
        bundle.chmod(0o755)
        self.log = root / "bundle.log"
        self.env_base = {"PATH": f"{bin_dir}:/usr/bin:/bin", "FAKE_BUNDLE_LOG": str(self.log),
                         "RUNNER_TEMP": str(root)}

    def run_script(self, platform, mode, **env):
        merged = {**self.env_base, **env}
        return subprocess.run(["bash", str(self.store / "push_listing.sh"), platform, mode], env=merged,
                              capture_output=True, text=True, check=False)

    def calls(self):
        if not self.log.exists():
            return []
        return [json.loads(line) for line in self.log.read_text().splitlines()]

    def fastlane_calls(self):
        return [c for c in self.calls() if c["args"][:2] == ["exec", "fastlane"] and c["args"][2] != "run"]

    def version_code_lookups(self):
        return [c for c in self.calls() if c["args"][2:4] == ["run", "google_play_track_version_codes"]]

    def test_play_listing_names_newest_internal_release(self):
        for mode in ("push", "verify"):
            with self.subTest(mode=mode):
                self.log.unlink(missing_ok=True)
                result = self.run_script("android", mode, FAKE_VERSION_CODES="41, 43, 42", **SECRETS)
                self.assertEqual(0, result.returncode, result.stderr)
                (lookup,) = self.version_code_lookups()
                self.assertIn("track:internal", lookup["args"])
                (call,) = self.fastlane_calls()
                args = call["args"]
                self.assertEqual("internal", args[args.index("--track") + 1])
                self.assertEqual("43", args[args.index("--version_code") + 1])

    def test_play_listing_without_internal_release_sends_no_version_code(self):
        result = self.run_script("android", "verify", **SECRETS)
        self.assertEqual(0, result.returncode, result.stderr)
        (call,) = self.fastlane_calls()
        self.assertNotIn("--version_code", call["args"])

    def test_push_never_submits(self):
        for platform in ("ios", "android"):
            result = self.run_script(platform, "push", **SECRETS)
            self.assertEqual(0, result.returncode, result.stderr)
        ios, android = self.fastlane_calls()
        self.assertEqual(["deliver"], ios["args"][2:3])
        self.assertIn("--submit_for_review false", " ".join(ios["args"]))
        self.assertIn("--automatic_release false", " ".join(ios["args"]))
        self.assertNotIn("true", ios["args"][ios["args"].index("--submit_for_review") + 1])
        # precheck cannot check in-app purchases with an API key and would fail the run after the upload.
        self.assertEqual("false", ios["args"][ios["args"].index("--precheck_include_in_app_purchases") + 1])
        self.assertEqual({"--metadata_path": True, "--screenshots_path": True}, ios["dirs"])
        self.assertEqual("1.2.3", ios["args"][ios["args"].index("--app_version") + 1])
        self.assertEqual("KEYID", ios["api_key"]["key_id"])
        self.assertEqual(["supply"], android["args"][2:3])
        self.assertNotIn("--track_promote_to", android["args"])
        self.assertNotIn("--validate_only", android["args"])
        self.assertEqual({"--metadata_path": True}, android["dirs"])
        self.assertEqual(SECRETS["GOOGLE_PLAY_SERVICE_ACCOUNT_JSON"], android["json_key"])
        self.assertTrue(android["gemfile"].endswith("store/Gemfile"))

    def test_push_WhenOptionalSetsPresent_ShouldReachFastlaneAndCheckThem(self):
        store = listing_support.make_store(Path(self.tmp.name) / "sets", optional=tuple(listing_support.OPTIONAL_SETS))
        self.store = store
        for platform in ("ios", "android"):
            result = self.run_script(platform, "push", **SECRETS)
            self.assertEqual(0, result.returncode, result.stderr)
        ios, android = self.fastlane_calls()
        # No fastlane flag changes: deliver tells the Duo set by pixel size, supply reads the folder names.
        self.assertEqual({"--metadata_path": True, "--screenshots_path": True}, ios["dirs"])
        self.assertEqual({"--metadata_path": True}, android["dirs"])
        duo = [f for f in ios["files"]["--screenshots_path"] if "ios-duo_" in f]
        self.assertEqual([f"en-US/ios-duo_{n}-screen{n}.png" for n in (1, 2, 3)], duo)
        images = [f for f in android["files"]["--metadata_path"]]
        for folder in ("sevenInchScreenshots", "tenInchScreenshots"):
            self.assertEqual([f"en-US/images/{folder}/{n}-screen{n}.png" for n in (1, 2, 3, 4)],
                             [f for f in images if f"/{folder}/" in f])

    def test_push_WhenOptionalSetsMissing_ShouldSendNoOptionalFiles(self):
        for platform in ("ios", "android"):
            self.assertEqual(0, self.run_script(platform, "push", **SECRETS).returncode)
        ios, android = self.fastlane_calls()
        self.assertEqual([], [f for f in ios["files"]["--screenshots_path"] if "ios-duo_" in f])
        self.assertEqual([], [f for f in android["files"]["--metadata_path"] if "InchScreenshots" in f])

    def test_push_WhenAPlaySetHasWrongSize_ShouldNotCallFastlane(self):
        store = listing_support.make_store(Path(self.tmp.name) / "sets", optional=("android-10in",))
        (store / "assets" / "export" / "android-10in" / "1-screen1.png").write_bytes(listing_support.png(1000, 1000))
        self.store = store
        result = self.run_script("android", "push", **SECRETS)
        self.assertNotEqual(0, result.returncode)
        self.assertIn("tenInchScreenshots/1-screen1.png: pixel size 1000x1000", result.stdout)
        self.assertEqual([], self.fastlane_calls())

    def test_key_files_are_owner_only(self):
        for platform in ("ios", "android"):
            result = self.run_script(platform, "push", **SECRETS)
            self.assertEqual(0, result.returncode, result.stderr)
        ios, android = self.fastlane_calls()
        self.assertEqual({"--api_key_path": "0o600"}, ios["key_modes"])
        self.assertEqual({"--json_key": "0o600"}, android["key_modes"])

    def test_push_refuses_a_listing_that_fails_the_checks(self):
        (self.store / "android" / "metadata" / "en-US" / "title.txt").write_text("t" * 31)
        result = self.run_script("android", "push", **SECRETS)
        self.assertNotEqual(0, result.returncode)
        self.assertIn("title.txt: 31 characters, limit 30", result.stdout)
        self.assertEqual([], self.fastlane_calls())

    def test_verify_android_is_validate_only(self):
        result = self.run_script("android", "verify", **SECRETS)
        self.assertEqual(0, result.returncode, result.stderr)
        (call,) = self.fastlane_calls()
        self.assertEqual("--validate_only true", " ".join(call["args"][call["args"].index("--validate_only"):]))
        self.assertNotIn("--track_promote_to", call["args"])

    def test_verify_ios_only_downloads(self):
        result = self.run_script("ios", "verify", **SECRETS)
        self.assertEqual(0, result.returncode, result.stderr)
        (call,) = self.fastlane_calls()
        self.assertEqual(["deliver", "download_metadata"], call["args"][2:4])
        self.assertNotIn("--submit_for_review", call["args"])
        self.assertNotIn("--screenshots_path", call["args"])

    def test_submit_play_uses_chosen_track_and_status(self):
        result = self.run_script("android", "submit", PLAY_TRACK="production", PLAY_RELEASE_STATUS="draft", **SECRETS)
        self.assertEqual(0, result.returncode, result.stderr)
        (call,) = self.fastlane_calls()
        args = call["args"]
        self.assertEqual("internal", args[args.index("--track") + 1])
        self.assertEqual("production", args[args.index("--track_promote_to") + 1])
        # --release_status only picks which internal release to promote; the promoted status is its own flag.
        self.assertEqual("completed", args[args.index("--release_status") + 1])
        self.assertEqual("draft", args[args.index("--track_promote_release_status") + 1])
        self.assertNotIn("--metadata_path", args)
        self.assertEqual("true", args[args.index("--skip_upload_metadata") + 1])
        self.assertEqual("true", args[args.index("--skip_upload_images") + 1])

    def test_submit_play_refuses_unknown_track_or_status(self):
        for track, status in (("beta", "completed"), ("alpha", "halted"), ("", "")):
            result = self.run_script("android", "submit", PLAY_TRACK=track, PLAY_RELEASE_STATUS=status, **SECRETS)
            self.assertNotEqual(0, result.returncode)
        self.assertEqual([], self.fastlane_calls())

    def test_submit_ios_attaches_newest_build_and_submits(self):
        result = self.run_script("ios", "submit", **SECRETS)
        self.assertEqual(0, result.returncode, result.stderr)
        (call,) = self.fastlane_calls()
        args = call["args"]
        self.assertEqual("latest", args[args.index("--build_number") + 1])
        self.assertEqual("true", args[args.index("--submit_for_review") + 1])
        self.assertEqual("false", args[args.index("--automatic_release") + 1])
        self.assertEqual("true", args[args.index("--skip_metadata") + 1])
        self.assertEqual("true", args[args.index("--skip_screenshots") + 1])
        self.assertEqual("false", args[args.index("--precheck_include_in_app_purchases") + 1])

    def test_missing_secret_names_it(self):
        cases = (("ios", "push", "ASC_API_KEY_ID"), ("ios", "submit", "ASC_API_KEY_P8"),
                 ("android", "verify", "GOOGLE_PLAY_SERVICE_ACCOUNT_JSON"))
        for platform, mode, missing in cases:
            with self.subTest(missing=missing):
                secrets = {k: v for k, v in SECRETS.items() if k != missing}
                result = self.run_script(platform, mode, **secrets)
                self.assertEqual(1, result.returncode)
                self.assertIn(f"Add the `{missing}` repository secret first", result.stderr)
        self.assertEqual([], self.calls())

    def test_ios_push_needs_app_version_before_anything_else(self):
        env = {k: v for k, v in SECRETS.items() if k != "ASC_API_KEY_ID"}
        env.pop("APP_VERSION")
        result = self.run_script("ios", "push", **env)
        self.assertEqual(1, result.returncode)
        self.assertIn("Set APP_VERSION first", result.stderr)
        self.assertNotIn("ASC_API_KEY_ID", result.stderr)
        self.assertEqual([], self.calls())

    def test_ios_push_sends_the_review_contact_and_sign_in_from_secrets(self):
        review = {"APP_REVIEW_FIRST_NAME": "Ada", "APP_REVIEW_LAST_NAME": "Lovelace",
                  "APP_REVIEW_EMAIL": "ada@example.com", "APP_REVIEW_PHONE": "+44 20 7946 0000",
                  "APP_REVIEW_DEMO_USER": "review@example.com", "APP_REVIEW_DEMO_PASSWORD": "s3cret pass"}
        result = self.run_script("ios", "push", **SECRETS, **review)
        self.assertEqual(0, result.returncode, result.stderr)
        (call,) = self.fastlane_calls()
        self.assertEqual({"demo_password.txt": "s3cret pass", "demo_user.txt": "review@example.com",
                          "email_address.txt": "ada@example.com", "first_name.txt": "Ada",
                          "last_name.txt": "Lovelace", "phone_number.txt": "+44 20 7946 0000"},
                         {k: v for k, v in call["review"].items() if k != "notes.txt"})
        self.assertIn("notes.txt", call["review"])
        self.assertEqual({"0o600"}, set(call["review_modes"].values()))
        self.assertNotIn("s3cret", result.stdout + result.stderr)

    def test_ios_push_without_review_secrets_sends_notes_only(self):
        result = self.run_script("ios", "push", **SECRETS)
        self.assertEqual(0, result.returncode, result.stderr)
        (call,) = self.fastlane_calls()
        self.assertEqual(["notes.txt"], list(call["review"]))

    def test_ios_push_refuses_a_partial_review_group(self):
        cases = ({"APP_REVIEW_FIRST_NAME": "Ada"}, {"APP_REVIEW_DEMO_PASSWORD": "pw"})
        for partial in cases:
            with self.subTest(partial=list(partial)):
                result = self.run_script("ios", "push", **SECRETS, **partial)
                self.assertEqual(1, result.returncode)
                self.assertIn("secrets or none; missing", result.stderr)
        self.assertEqual([], self.fastlane_calls())

    def test_rejects_unknown_platform_or_mode(self):
        self.assertEqual(1, self.run_script("web", "push", **SECRETS).returncode)
        self.assertEqual(1, self.run_script("ios", "release", **SECRETS).returncode)


if __name__ == "__main__":
    unittest.main()
