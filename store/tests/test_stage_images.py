import shutil
import tempfile
import unittest
from pathlib import Path

import listing_support
import stage_images


class StageImagesTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.store = listing_support.make_store(self.root)
        self.out = self.root / "out"

    def test_stages_fastlane_layout(self):
        stage_images.stage(self.store, self.out, [])
        ios = self.out / "ios"
        self.assertEqual("Fixture", (ios / "metadata" / "en-US" / "name.txt").read_text())
        self.assertTrue((ios / "metadata" / "review_information" / "notes.txt").is_file())
        self.assertTrue((ios / "metadata" / "primary_category.txt").is_file())
        self.assertEqual("2026 Fixture", (ios / "metadata" / "copyright.txt").read_text())
        self.assertTrue((ios / "age_rating.json").is_file())
        self.assertTrue((ios / "screenshots" / "en-US" / "ios-6.9_1-screen1.png").is_file())
        self.assertTrue((ios / "screenshots" / "en-US" / "ios-6.3_5-screen5.png").is_file())
        android = self.out / "android" / "metadata" / "en-US"
        self.assertTrue((android / "changelogs" / "default.txt").is_file())
        self.assertTrue((android / "images" / "icon.png").is_file())
        self.assertTrue((android / "images" / "featureGraphic.png").is_file())
        self.assertTrue((android / "images" / "phoneScreenshots" / "2-screen2.png").is_file())

    def test_mirrors_locales_at_staging(self):
        stage_images.stage(self.store, self.out, ["de-DE"])
        self.assertEqual("Fixture", (self.out / "ios" / "metadata" / "de-DE" / "name.txt").read_text())
        self.assertTrue((self.out / "ios" / "screenshots" / "de-DE" / "ios-6.5_1-screen1.png").is_file())
        self.assertTrue((self.out / "android" / "metadata" / "de-DE" / "title.txt").is_file())
        self.assertTrue((self.out / "android" / "metadata" / "de-DE" / "images" / "icon.png").is_file())

    def test_refuses_committed_mirrored_locale(self):
        (self.store / "android" / "metadata" / "de-DE").mkdir()
        with self.assertRaisesRegex(stage_images.StagingError, "de-DE is mirrored"):
            stage_images.stage(self.store, self.out, ["de-DE"])

    def test_refuses_committed_mirrored_locale_on_ios_path(self):
        (self.store / "ios" / "metadata" / "de-DE").mkdir()
        with self.assertRaisesRegex(stage_images.StagingError, "de-DE is mirrored"):
            stage_images.stage(self.store, self.out, ["de-DE"])

    def test_refuses_badly_named_image(self):
        (self.store / "assets" / "export" / "ios-6.9" / "shot.png").write_bytes(b"")
        with self.assertRaisesRegex(stage_images.StagingError, r"<n>-<screen>\.png"):
            stage_images.stage(self.store, self.out, [])

    def test_refuses_missing_text_file(self):
        (self.store / "ios" / "metadata" / "en-US" / "name.txt").unlink()
        with self.assertRaisesRegex(stage_images.StagingError, "missing"):
            stage_images.stage(self.store, self.out, [])

    def test_stage_WhenNewSetsMissing_ShouldStageAsToday(self):
        stage_images.stage(self.store, self.out, [])
        self.assertEqual([], list((self.out / "ios" / "screenshots" / "en-US").glob("ios-duo_*")))
        images = self.out / "android" / "metadata" / "en-US" / "images"
        self.assertFalse((images / "sevenInchScreenshots").exists())
        self.assertFalse((images / "tenInchScreenshots").exists())

    def test_stage_WhenOldSetMissing_ShouldStillRefuse(self):
        shutil.rmtree(self.store / "assets" / "export" / "android-phone")
        with self.assertRaisesRegex(stage_images.StagingError, "missing image folder"):
            stage_images.stage(self.store, self.out, [])

    def test_stage_WhenDuoSetPresent_ShouldStageIt(self):
        store = listing_support.make_store(self.root / "duo", optional=("ios-duo",))
        stage_images.stage(store, self.out, ["de-DE"])
        for locale in ("en-US", "de-DE"):
            shots = sorted(p.name for p in (self.out / "ios" / "screenshots" / locale).glob("ios-duo_*"))
            self.assertEqual(["ios-duo_1-screen1.png", "ios-duo_2-screen2.png", "ios-duo_3-screen3.png"], shots)

    def test_stage_WhenPlayTabletSetPresent_ShouldStageIt(self):
        store = listing_support.make_store(self.root / "tab", optional=("android-7in", "android-10in"))
        stage_images.stage(store, self.out, [])
        images = self.out / "android" / "metadata" / "en-US" / "images"
        self.assertEqual(4, len(list((images / "sevenInchScreenshots").glob("*.png"))))
        self.assertEqual(4, len(list((images / "tenInchScreenshots").glob("*.png"))))

    def test_stage_WhenOptionalSetFolderIsEmpty_ShouldRefuse(self):
        for name in ("ios-duo", "android-7in", "android-10in"):
            with self.subTest(set=name):
                store = listing_support.make_store(self.root / name, optional=())
                (store / "assets" / "export" / name).mkdir()
                with self.assertRaisesRegex(stage_images.StagingError, "holds 0 images, at least"):
                    stage_images.stage(store, self.root / f"out-{name}", [])

    def test_stage_WhenPlaySetBelowItsMinimum_ShouldRefuse(self):
        store = listing_support.make_store(self.root / "few", optional=("android-10in",))
        (store / "assets" / "export" / "android-10in" / "4-screen4.png").unlink()
        with self.assertRaisesRegex(stage_images.StagingError, "holds 3 images, at least 4 needed"):
            stage_images.stage(store, self.out, [])

    def test_stage_minimums_match_the_checks(self):
        import check_listing
        self.assertEqual({"ios-duo": check_listing.IOS_DUO_MIN, "android-7in": check_listing.PLAY_LARGE_MIN,
                          "android-10in": check_listing.PLAY_LARGE_MIN}, stage_images.OPTIONAL_MIN)

    def test_stage_WhenDuoSetBadlyNamed_ShouldRefuse(self):
        store = listing_support.make_store(self.root / "bad", optional=("ios-duo",))
        (store / "assets" / "export" / "ios-duo" / "shot.png").write_bytes(b"")
        with self.assertRaisesRegex(stage_images.StagingError, r"<n>-<screen>\.png"):
            stage_images.stage(store, self.out, [])


if __name__ == "__main__":
    unittest.main()
