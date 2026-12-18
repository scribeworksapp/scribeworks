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

    def test_journey_job_needs_the_build_and_is_the_only_one_that_writes(self):
        text = (ROOT / ".github" / "workflows" / "mobile-release.yml").read_text()
        job = self.job(text, "publish-journey")
        self.assertIn("needs: build\n", job)
        self.assertIn("needs.build.result == 'success'", job)
        self.assertIn("contents: write", job)
        self.assertEqual(1, text.count("contents: write"))
        self.assertIn("permissions:\n  contents: read\n", text[:text.index("\njobs:")])

    def test_journey_job_names_the_release_after_the_run_number_and_never_blocks_another_job(self):
        text = (ROOT / ".github" / "workflows" / "mobile-release.yml").read_text()
        job = self.job(text, "publish-journey")
        self.assertIn("APP_VERSION_PATCH: ${{ github.run_number }}", job)
        self.assertIn("python3 store/app_version.py --print", job)
        self.assertIn('tag="app-v$APP_VERSION"', job)
        self.assertIn("--prerelease --latest=false", job)
        self.assertIn('--target "$GITHUB_SHA"', job)
        self.assertIn("--clobber", job)
        for other in re.findall(r"^  ([a-z-]+):$", text[text.index("\njobs:"):], re.M):
            if other != "publish-journey":
                self.assertNotIn("publish-journey", self.job(text, other).split("steps:")[0], other)

    def test_app_compat_runs_both_checks_and_the_second_runs_after_a_failed_first(self):
        text = (ROOT / ".github" / "workflows" / "ci.yml").read_text()
        job = self.job(text, "app-compat")
        self.assertIn("fetch-depth: 0", job)
        self.assertIn("filter: blob:none", job)
        self.assertIn("needs.changes.outputs.appcompat == 'true'", job)
        self.assertIn("run: dotnet run --configuration Release --project src/ScribeWorks.AppCompat\n", job)
        self.assertIn("-- journeys --old-servers", job)
        self.assertIn("!cancelled()", job[job.index("older servers"):])
        self.assertNotIn("continue-on-error", job)

    @staticmethod
    def job(text, name):
        start = text.index(f"\n  {name}:") + 1
        following = re.search(r"^  [a-z-]+:$", text[start + 1:], re.M)
        return text[start:start + 1 + following.start()] if following else text[start:]


if __name__ == "__main__":
    unittest.main()
