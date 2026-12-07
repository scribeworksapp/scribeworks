package app.scribeworks.mobile.wear

import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.captureRoboImage
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** W1 to W6 of design/scr-562-watch-remote, rendered with a FakePhoneLink at a fixed clock. */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w192dp-h192dp-round-xhdpi")
class WearScreenScreenshotTest {
  @get:Rule val composeRule = createComposeRule()

  private val now = 10_000_000L
  private fun state(phase: String, bookmarks: Int = 2) =
    LinkState.Connected(WatchState(phase, "r1", 2_052_000L, now, bookmarks))

  /** With the clock paused a frame is needed to recompose; 100 ms is short of every timer on the screen (1 s tick, 2 s notice). */
  private fun settle() {
    composeRule.waitForIdle()
    composeRule.mainClock.advanceTimeBy(100)
    composeRule.waitForIdle()
  }

  private fun show(link: FakePhoneLink) {
    composeRule.mainClock.autoAdvance = false
    composeRule.setContent { WearTheme { WearScreen(link, now = { now }) } }
    settle()
  }

  private fun shoot(name: String) {
    composeRule.onRoot().captureRoboImage("build/outputs/roborazzi/$name.png")
  }

  @Test
  fun w1_recording() {
    show(FakePhoneLink(state("recording")))
    shoot("w1-app-recording")
  }

  @Test
  fun w2_paused() {
    show(FakePhoneLink(state("paused")))
    shoot("w2-app-paused")
  }

  @Test
  fun w3_stop_confirm() {
    show(FakePhoneLink(state("recording")))
    composeRule.onNodeWithContentDescription("Stop").performClick()
    settle()
    shoot("w3-stop-confirm")
  }

  @Test
  fun w4_bookmark_added() {
    val link = FakePhoneLink(state("recording"))
    show(link)
    composeRule.onNodeWithContentDescription("Bookmark").performClick()
    settle()
    link.emit(state("recording", bookmarks = 3))
    settle()
    shoot("w4-bookmark-added")
  }

  @Test
  fun w5_not_recording() {
    show(FakePhoneLink(LinkState.Connected(WatchState("idle", "", 0L, now, 0))))
    shoot("w5-app-not-recording")
  }

  @Test
  fun w6a_phone_not_connected() {
    show(FakePhoneLink(LinkState.NotConnected))
    shoot("w6-phone-not-connected-a")
  }

  @Test
  fun w6b_couldnt_reach() {
    val link = FakePhoneLink(state("recording")).apply { nextResult = SendResult.FAILED }
    show(link)
    composeRule.onNodeWithContentDescription("Pause").performClick()
    settle()
    shoot("w6-couldnt-reach-b")
  }
}
