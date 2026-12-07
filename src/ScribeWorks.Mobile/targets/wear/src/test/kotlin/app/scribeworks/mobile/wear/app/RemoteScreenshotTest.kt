package app.scribeworks.mobile.wear.app

import androidx.compose.runtime.Composable
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onRoot
import androidx.test.ext.junit.runners.AndroidJUnit4
import app.scribeworks.mobile.wear.LinkState
import app.scribeworks.mobile.wear.WatchState
import app.scribeworks.mobile.wear.WearTheme
import com.github.takahirom.roborazzi.captureRoboImage
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** One PNG per mock-up W1 to W6 (W6 has two), at the mock-ups' 225 dp round size, with a fixed clock. */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w225dp-h225dp-round-xhdpi")
class RemoteScreenshotTest {
  @get:Rule val composeRule = createComposeRule()

  private val recording = WatchState("recording", "rec-1", 2_052_000, 1_000, 2)

  private fun shoot(
    name: String,
    link: LinkState,
    clock: String = "10:42",
    nowMs: Long = 1_000,
    notice: Notice? = null,
    confirming: Boolean = false,
  ) {
    composeRule.setContent {
      WearTheme { Frame(link, nowMs, notice, confirming, clock) }
    }
    composeRule.onRoot().captureRoboImage("build/outputs/roborazzi/$name.png")
  }

  @Composable
  private fun Frame(link: LinkState, nowMs: Long, notice: Notice?, confirming: Boolean, clock: String) {
    RemoteContent(link, nowMs, notice, confirming, FixedTimeSource(clock), {}, {}, {}, {}, {})
  }

  @Test fun w1_app_recording() = shoot("w1-app-recording", LinkState.Connected(recording))

  @Test
  fun w2_app_paused() = shoot("w2-app-paused", LinkState.Connected(recording.copy(phase = "paused")), clock = "10:44")

  @Test fun w3_stop_confirm() = shoot("w3-stop-confirm", LinkState.Connected(recording), confirming = true)

  @Test
  fun w4_bookmark_added() =
    shoot("w4-bookmark-added", LinkState.Connected(recording), nowMs = 4_000, notice = Notice.BookmarkAdded(3))

  @Test
  fun w5_app_not_recording() =
    shoot("w5-app-not-recording", LinkState.Connected(WatchState("idle", "", 0, 0, 0)), clock = "10:50")

  @Test fun w6a_phone_not_connected() = shoot("w6a-phone-not-connected", LinkState.NotConnected)

  @Test
  fun w6b_couldnt_reach() = shoot("w6b-couldnt-reach", LinkState.Connected(recording), notice = Notice.CouldntReach)
}
