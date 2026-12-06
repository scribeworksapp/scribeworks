import tempfile
import unittest
from pathlib import Path

import listing_support  # puts store/ on sys.path
import check_listing
import stage_images


class CheckListingTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name)
        stage_images.stage(listing_support.make_store(root), root / "out", [])
        self.staged = root / "out"
        self.ios = self.staged / "ios" / "metadata" / "en-US"
        self.android = self.staged / "android" / "metadata" / "en-US"

    def problems(self):
        return check_listing.check(self.staged)

    def test_valid_listing_passes(self):
        self.assertEqual([], self.problems())

    def test_text_with_trailing_newline_fails(self):
        (self.ios / "subtitle.txt").write_text("Fixture sub\n")
        self.assertEqual(["ios/metadata/en-US/subtitle.txt: has a trailing newline or space "
                          "(supply and deliver send the bytes as they are)"], self.problems())

    def test_text_with_trailing_space_fails(self):
        (self.android / "title.txt").write_text("Fixture ")
        self.assertIn("trailing newline or space", self.problems()[0])

    def test_over_limit_fails_naming_field(self):
        (self.ios / "keywords.txt").write_text("k" * 101)
        (self.android / "short_description.txt").write_text("s" * 81)
        problems = self.problems()
        self.assertEqual(2, len(problems))
        self.assertIn("ios/metadata/en-US/keywords.txt: 101 characters, limit 100", problems)
        self.assertIn("android/metadata/en-US/short_description.txt: 81 characters, limit 80", problems)

    def test_at_limit_passes(self):
        (self.ios / "name.txt").write_text("n" * 30)
        (self.android / "full_description.txt").write_text("f" * 4000)
        self.assertEqual([], self.problems())

    def test_every_limit_is_the_specs(self):
        self.assertEqual({"name": 30, "subtitle": 30, "keywords": 100, "promotional_text": 170,
                          "description": 4000}, check_listing.IOS_LIMITS)
        self.assertEqual({"title": 30, "short_description": 80, "full_description": 4000},
                         {k: v for k, v in check_listing.ANDROID_LIMITS.items() if k != "changelogs/default"})

    def test_each_field_fails_one_over_its_limit(self):
        cases = [(self.ios, name, limit) for name, limit in check_listing.IOS_LIMITS.items()]
        cases += [(self.android, name, limit) for name, limit in check_listing.ANDROID_LIMITS.items()
                  if name != "changelogs/default"]
        for folder, name, limit in cases:
            with self.subTest(field=name):
                path = folder / f"{name}.txt"
                original = path.read_text()
                path.write_text("x" * limit)
                self.assertEqual([], self.problems())
                path.write_text("x" * (limit + 1))
                (problem,) = self.problems()
                self.assertIn(f"{name}.txt: {limit + 1} characters, limit {limit}", problem)
                path.write_text(original)

    def test_wrong_screenshot_count_fails(self):
        (self.android / "images" / "phoneScreenshots" / "5-screen5.png").unlink()
        self.assertEqual(["android/metadata/en-US/images/phoneScreenshots: expected 5 screenshots, found 4"],
                         self.problems())

    def test_wrong_pixel_size_fails(self):
        shot = self.staged / "ios" / "screenshots" / "en-US" / "ios-6.5_2-screen2.png"
        shot.write_bytes(listing_support.png(1320, 2868))
        self.assertEqual(["ios/screenshots/en-US/ios-6.5_2-screen2.png: pixel size 1320x2868, expected 1284x2778"],
                         self.problems())

    def test_wrong_play_icon_and_feature_size_fail(self):
        (self.android / "images" / "icon.png").write_bytes(listing_support.png(511, 512))
        (self.android / "images" / "featureGraphic.png").write_bytes(listing_support.png(1024, 501))
        problems = self.problems()
        self.assertEqual(2, len(problems))
        self.assertIn("icon.png: pixel size 511x512, expected 512x512", problems[0])
        self.assertIn("featureGraphic.png: pixel size 1024x501, expected 1024x500", problems[1])

    def test_missing_text_file_fails(self):
        (self.ios / "description.txt").unlink()
        self.assertEqual(["ios/metadata/en-US/description.txt: missing"], self.problems())

    def test_missing_copyright_fails(self):
        (self.ios.parent / "copyright.txt").unlink()
        self.assertEqual(["ios/metadata/copyright.txt: missing"], self.problems())

    def test_badly_named_screenshot_fails(self):
        (self.android / "images" / "phoneScreenshots" / "5-screen5.png").rename(
            self.android / "images" / "phoneScreenshots" / "last.png")
        self.assertTrue(any("last.png: name must be" in p for p in self.problems()))

    def test_main_exits_non_zero_naming_violation(self):
        (self.ios / "name.txt").write_text("n" * 31)
        self.assertEqual(1, check_listing.main([str(self.staged)]))


class OptionalSetsCheckTests(unittest.TestCase):
    """A listing that carries the optional sets (iPhone Duo, Play 7-inch and 10-inch)."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name)
        store = listing_support.make_store(root, optional=("ios-duo", "android-7in", "android-10in"))
        stage_images.stage(store, root / "out", [])
        self.staged = root / "out"
        self.android = self.staged / "android" / "metadata" / "en-US"

    def problems(self):
        return check_listing.check(self.staged)

    def duo(self, n=1):
        return self.staged / "ios" / "screenshots" / "en-US" / f"ios-duo_{n}-screen{n}.png"

    def test_check_WhenDuoSetHasRightSizes_ShouldPass(self):
        for n, (w, h) in enumerate([(1398, 2034), (2034, 1398), (2007, 2853), (2853, 2007)], start=1):
            self.duo(n).write_bytes(listing_support.png(w, h))
        self.assertTrue(self.duo(4).exists())
        self.assertEqual([], self.problems())

    def test_check_WhenDuoSetHasWrongSize_ShouldNameIt(self):
        self.duo(2).write_bytes(listing_support.png(1320, 2868))
        (problem,) = self.problems()
        self.assertEqual("ios/screenshots/en-US/ios-duo_2-screen2.png: pixel size 1320x2868, expected one of "
                         "1398x2034, 2034x1398, 2007x2853, 2853x2007", problem)

    def test_check_WhenDuoSetHasTooManyShots_ShouldFail(self):
        for n in range(4, 12):
            self.duo(n).write_bytes(listing_support.png(2007, 2853))
        (problem,) = self.problems()
        self.assertEqual("ios/screenshots/en-US/ios-duo: expected 1-10 screenshots, found 11", problem)

    def test_check_WhenPlaySetFolderIsEmpty_ShouldFailItsMinimum(self):
        folder = self.android / "images" / "sevenInchScreenshots"
        for shot in folder.iterdir():
            shot.unlink()
        self.assertEqual(["android/metadata/en-US/images/sevenInchScreenshots: expected 4-8 screenshots, found 0"],
                         self.problems())

    def test_check_WhenPlayTabletSetPresent_ShouldCheckIt(self):
        folder = self.android / "images" / "tenInchScreenshots"
        self.assertEqual([], self.problems())
        (folder / "4-screen4.png").unlink()
        (folder / "3-screen3.png").write_bytes(listing_support.png(1080, 1200))
        (folder / "2-screen2.png").write_bytes(listing_support.png(900, 1600))
        problems = self.problems()
        self.assertIn("android/metadata/en-US/images/tenInchScreenshots: expected 4-8 screenshots, found 3", problems)
        self.assertIn("tenInchScreenshots/2-screen2.png: pixel size 900x1600, each side must be 1080-7680", problems[1])
        self.assertIn("tenInchScreenshots/3-screen3.png: pixel size 1080x1200, expected 16:9 or 9:16", problems[2])
        self.assertEqual(3, len(problems))


class OptionalSetsMissingCheckTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name)
        stage_images.stage(listing_support.make_store(root), root / "out", [])
        self.staged = root / "out"
        self.android = self.staged / "android" / "metadata" / "en-US"

    def problems(self):
        return check_listing.check(self.staged)

    def test_check_WhenDuoSetMissing_ShouldPass(self):
        self.assertFalse(list((self.staged / "ios" / "screenshots" / "en-US").glob("ios-duo_*")))
        self.assertEqual([], self.problems())

    def test_check_WhenPlayTabletSetMissing_ShouldPass(self):
        images = self.android / "images"
        self.assertFalse((images / "sevenInchScreenshots").exists() or (images / "tenInchScreenshots").exists())
        self.assertEqual([], self.problems())


if __name__ == "__main__":
    unittest.main()
