package app.scribeworks.mobile.wear

import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w192dp-h192dp-round-xhdpi")
class WearScreenTest {
  @get:Rule val composeRule = createComposeRule()

  private var now = 1_000_000L
  private fun recording(phase: String = "recording", bookmarks: Int = 2) =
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

  @Test
  fun pause_sends_pause_with_the_current_recording_id() {
    val link = FakePhoneLink(recording())
    show(link)
    composeRule.onNodeWithContentDescription("Pause").performClick()
    settle()
    assertEquals(listOf("pause" to "r1"), link.sent)
  }

  @Test
  fun resume_is_offered_while_paused() {
    val link = FakePhoneLink(recording("paused"))
    show(link)
    composeRule.onNodeWithText("Paused", substring = true).assertExists()
    composeRule.onNodeWithContentDescription("Resume").performClick()
    settle()
    assertEquals(listOf("resume" to "r1"), link.sent)
  }

  @Test
  fun stop_asks_first_and_cancel_sends_nothing() {
    val link = FakePhoneLink(recording())
    show(link)
    composeRule.onNodeWithContentDescription("Stop").performClick()
    settle()
    composeRule.onNodeWithText("Stop and save?").assertExists()
    assertEquals(emptyList<Pair<String, String>>(), link.sent)
    composeRule.onNodeWithContentDescription("Cancel").performClick()
    settle()
    assertEquals(emptyList<Pair<String, String>>(), link.sent)
  }

  @Test
  fun confirming_stop_sends_stop_once() {
    val link = FakePhoneLink(recording())
    show(link)
    composeRule.onNodeWithContentDescription("Stop").performClick()
    settle()
    composeRule.onNodeWithContentDescription("Stop and save").performClick()
    settle()
    assertEquals(listOf("stop" to "r1"), link.sent)
  }

  @Test
  fun not_connected_shows_dashes_and_disables_the_buttons() {
    val link = FakePhoneLink(LinkState.NotConnected)
    show(link)
    composeRule.onNodeWithText("--:--").assertExists()
    composeRule.onNodeWithText("Phone not connected").assertExists()
    composeRule.onNodeWithContentDescription("Pause").assertIsNotEnabled()
    composeRule.onNodeWithContentDescription("Bookmark").assertIsNotEnabled()
    composeRule.onNodeWithContentDescription("Stop").assertIsNotEnabled()
  }

  @Test
  fun a_failed_send_shows_couldnt_reach_your_phone() {
    val link = FakePhoneLink(recording()).apply { nextResult = SendResult.FAILED }
    show(link)
    composeRule.onNodeWithContentDescription("Bookmark").performClick()
    settle()
    composeRule.onNodeWithText("Couldn't reach your phone", substring = true).assertExists()
  }

  @Test
  fun idle_shows_not_recording_with_no_start_button() {
    val link = FakePhoneLink(LinkState.Connected(WatchState("idle", "", 0L, now, 0)))
    show(link)
    composeRule.onNodeWithText("Not recording").assertExists()
    composeRule.onNodeWithText("Start on your phone").assertExists()
    composeRule.onNodeWithContentDescription("Pause").assertDoesNotExist()
  }

  @Test
  fun a_stop_dialog_left_open_does_not_come_back_with_the_next_recording() {
    val link = FakePhoneLink(recording())
    show(link)
    composeRule.onNodeWithContentDescription("Stop").performClick()
    settle()
    composeRule.onNodeWithText("Stop and save?").assertExists()
    link.emit(LinkState.Connected(WatchState("idle", "", 0L, now, 0)))
    settle()
    composeRule.onNodeWithText("Stop and save?").assertDoesNotExist()
    link.emit(LinkState.Connected(WatchState("recording", "r2", 0L, now, 0)))
    settle()
    composeRule.onNodeWithText("Stop and save?").assertDoesNotExist()
    composeRule.onNodeWithContentDescription("Pause").assertExists()
    assertEquals(emptyList<Pair<String, String>>(), link.sent)
  }

  @Test
  fun a_new_state_never_shows_less_than_its_elapsed_time() {
    val link = FakePhoneLink(recording())
    show(link)
    // The watch clock has moved on since the last tick; the new state is sent at the new time.
    now += 5_000L
    link.emit(LinkState.Connected(WatchState("recording", "r1", 60_000L, now, 2)))
    settle()
    composeRule.onNodeWithText("1:00").assertExists()
  }

  @Test
  fun a_notice_clears_after_its_time() {
    val link = FakePhoneLink(recording()).apply { nextResult = SendResult.FAILED }
    show(link)
    composeRule.onNodeWithContentDescription("Pause").performClick()
    settle()
    composeRule.onNodeWithText("Couldn't reach your phone", substring = true).assertExists()
    composeRule.mainClock.advanceTimeBy(3_100)
    composeRule.waitForIdle()
    composeRule.onNodeWithText("Couldn't reach your phone", substring = true).assertDoesNotExist()
  }
}
