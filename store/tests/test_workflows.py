import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


class WorkflowAndGemfileTests(unittest.TestCase):
    def test_submit_has_a_guard_job_that_fails_off_main(self):
        text = (ROOT / ".github" / "workflows" / "store-submit.yml").read_text()
        self.assertIn("Run Store submit from main", text)
        self.assertIn("if: ${{ github.ref != 'refs/heads/main' }}", text)
        self.assertEqual(2, text.count("needs: guard"))
        self.assertNotIn("github.ref == 'refs/heads/main'", text)

    def test_listing_emits_one_notice_on_a_fork(self):
        text = (ROOT / ".github" / "workflows" / "store-listing.yml").read_text()
        check = text[text.index("  check:"):text.index("  dry-run-android:")]
        self.assertEqual(1, check.count("::notice::"))
        self.assertEqual(2, text.count("if: ${{ !github.event.pull_request.head.repo.fork }}"))

    def test_each_dry_run_is_skipped_with_a_notice_until_its_secrets_exist(self):
        text = (ROOT / ".github" / "workflows" / "store-listing.yml").read_text()
        android = text[text.index("  dry-run-android:"):text.index("  dry-run-ios:")]
        ios = text[text.index("  dry-run-ios:"):]
        unset = "env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON == ''"
        set_ = "env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON != ''"
        self.assertEqual(1, android.count("::notice::"))
        self.assertEqual(1, android.count(unset))
        self.assertEqual(android.count("- name:") + android.count("- uses:") - 1, android.count(set_))
        unset = "env.ASC_API_KEY_ID == '' && env.ASC_API_KEY_ISSUER_ID == '' && env.ASC_API_KEY_P8 == ''"
        set_ = "env.ASC_API_KEY_ID != '' || env.ASC_API_KEY_ISSUER_ID != '' || env.ASC_API_KEY_P8 != ''"
        self.assertEqual(1, ios.count("::notice::"))
        self.assertEqual(1, ios.count(unset))
        self.assertEqual(ios.count("- name:") + ios.count("- uses:") - 1, ios.count(set_))

    def test_fastlane_floor_knows_the_new_iphone_sizes(self):
        match = re.search(r'gem "fastlane", "~> (\d+)\.(\d+)"', (ROOT / "store" / "Gemfile").read_text())
        self.assertIsNotNone(match)
        self.assertGreaterEqual((int(match[1]), int(match[2])), (2, 242))

    def test_listing_ios_job_exports_the_build_jobs_version(self):
        text = (ROOT / ".github" / "workflows" / "mobile-release.yml").read_text()
        job = text[text.index("  listing-ios:"):text.index("\n  testflight:")]
        self.assertIn("APP_VERSION_PATCH: ${{ github.run_number }}", job)
        self.assertIn('APP_VERSION=$(python3 store/app_version.py --print)', job)

    def test_testflight_job_waits_for_this_runs_version_and_never_prints_secrets(self):
        text = (ROOT / ".github" / "workflows" / "mobile-release.yml").read_text()
        job = text[text.index("\n  testflight:"):text.index("  listing-android:")]
        self.assertIn("APP_VERSION_PATCH: ${{ github.run_number }}", job)
        self.assertIn("python3 store/app_version.py --print", job)
        self.assertIn("python3 -I store/testflight.py", job)
        self.assertIn("vars.TESTFLIGHT_EXTERNAL == 'true'", job)
        self.assertNotIn("echo \"$TESTFLIGHT", job)
        for name in ("TESTFLIGHT_TESTERS", "TESTFLIGHT_FEEDBACK_EMAIL", "APP_REVIEW_DEMO_PASSWORD"):
            self.assertIn(f"{name}: ${{{{ secrets.{name} }}}}", job)

    def test_listing_ios_job_gets_the_review_secrets(self):
        text = (ROOT / ".github" / "workflows" / "mobile-release.yml").read_text()
        job = text[text.index("  listing-ios:"):text.index("\n  testflight:")]
        for name in ("APP_REVIEW_FIRST_NAME", "APP_REVIEW_LAST_NAME", "APP_REVIEW_EMAIL", "APP_REVIEW_PHONE",
                     "APP_REVIEW_DEMO_USER", "APP_REVIEW_DEMO_PASSWORD"):
            self.assertIn(f"{name}: ${{{{ secrets.{name} }}}}", job)

    def test_a_push_to_main_builds_submits_and_lists_both_platforms(self):
        text = (ROOT / ".github" / "workflows" / "mobile-release.yml").read_text()
        self.assertIn("      - store/**\n", text[:text.index("  workflow_dispatch:")])
        self.assertIn("(vars.MOBILE_AUTO_PLATFORM || 'all')", text)
        self.assertNotIn("github.event_name != 'push' && inputs.listing", text)
        for name, platform in (("listing-ios", "ios"), ("listing-android", "android")):
            start = text.index(f"  {name}:")
            job = text[start:text.index("    steps:", start)]
            self.assertIn("(github.event_name == 'push' || inputs.listing)", job)
            self.assertIn(f"""contains(fromJSON('["all", "{platform}"]'), needs.guard.outputs.platform)""", job)


if __name__ == "__main__":
    unittest.main()
