import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TEXT = (ROOT / ".github" / "workflows" / "wear-release.yml").read_text()


class WearReleaseWorkflowTests(unittest.TestCase):
    def test_runs_only_on_manual_dispatch(self):
        on = TEXT[TEXT.index("\non:"):TEXT.index("\nconcurrency:")]
        self.assertIn("workflow_dispatch:", on)
        for trigger in ("push:", "pull_request", "schedule:", "workflow_run"):
            self.assertNotIn(trigger, on)

    def test_phone_version_code_is_required_with_no_default(self):
        block = TEXT[TEXT.index("      phone_version_code:"):TEXT.index("      track:")]
        self.assertIn("required: true", block)
        self.assertNotIn("default:", block)

    def test_track_defaults_to_a_wear_form_factor_track(self):
        block = TEXT[TEXT.index("      track:"):TEXT.index("      release_status:")]
        self.assertIn("default: wear:qa", block)
        self.assertIn("^wear:", TEXT)

    def test_wear_version_code_is_a_billion_plus_the_phone_code(self):
        self.assertIn("$((1000000000 + PHONE_VERSION_CODE))", TEXT)
        self.assertIn('-PwearVersionCode="$WEAR_VERSION_CODE"', TEXT)

    def test_signing_properties_come_from_the_four_secrets(self):
        pairs = {
            "wearUploadStorePassword": "WEAR_UPLOAD_KEYSTORE_PASSWORD",
            "wearUploadKeyAlias": "WEAR_UPLOAD_KEY_ALIAS",
            "wearUploadKeyPassword": "WEAR_UPLOAD_KEY_PASSWORD",
        }
        for prop, env in pairs.items():
            self.assertIn(f'-P{prop}="${env}"', TEXT)
            self.assertIn(f"{env}: ${{{{ secrets.{env} }}}}", TEXT)
        self.assertIn("WEAR_UPLOAD_KEYSTORE_BASE64: ${{ secrets.WEAR_UPLOAD_KEYSTORE_BASE64 }}", TEXT)
        self.assertIn("-PwearUploadStoreFile=", TEXT)

    def test_builds_the_wear_bundle_and_uploads_with_the_play_service_account(self):
        self.assertIn("./gradlew :wear:bundleRelease", TEXT)
        self.assertIn("GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: ${{ secrets.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON }}", TEXT)
        self.assertIn("bundle exec fastlane supply", TEXT)
        self.assertIn("name: wear-release-aab", TEXT)

    def test_never_prints_a_secret(self):
        for line in TEXT.splitlines():
            if re.match(r"\s*(echo|printf)\b", line) and "base64 -d" not in line and "> \"$" not in line:
                self.assertNotRegex(line, r"secrets\.|\$\{?(WEAR_UPLOAD|GOOGLE_PLAY)")

    def test_release_runs_only_from_main(self):
        guard = TEXT[TEXT.index("  guard:"):TEXT.index("  release:")]
        self.assertIn("github.ref != 'refs/heads/main'", guard)
        self.assertIn("exit 1", guard)
        self.assertIn("    needs: guard", TEXT[TEXT.index("  release:"):])

    def test_does_not_use_the_phone_build_action(self):
        self.assertNotIn("mobile-android-build", TEXT)


if __name__ == "__main__":
    unittest.main()
