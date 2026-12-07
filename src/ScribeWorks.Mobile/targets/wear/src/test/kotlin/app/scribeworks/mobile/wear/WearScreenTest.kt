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

  private val now = 1_000_000L
  private fun recording(phase: String = "recording", bookmarks: Int = 2) =
    LinkState.Connected(WatchState(phase, "r1", 2_052_000L, now, bookmarks))

  private fun show(link: FakePhoneLink) {
    composeRule.mainClock.autoAdvance = false
    composeRule.setContent { WearTheme { WearScreen(link, now = { now }) } }
    composeRule.waitForIdle()
  }

  @Test
  fun pause_sends_pause_with_the_current_recording_id() {
    val link = FakePhoneLink(recording())
    show(link)
    composeRule.onNodeWithContentDescription("Pause").performClick()
    composeRule.waitForIdle()
    assertEquals(listOf("pause" to "r1"), link.sent)
  }

  @Test
  fun resume_is_offered_while_paused() {
    val link = FakePhoneLink(recording("paused"))
    show(link)
    composeRule.onNodeWithText("Paused", substring = true).assertExists()
    composeRule.onNodeWithContentDescription("Resume").performClick()
    composeRule.waitForIdle()
    assertEquals(listOf("resume" to "r1"), link.sent)
  }

  @Test
  fun stop_asks_first_and_cancel_sends_nothing() {
    val link = FakePhoneLink(recording())
    show(link)
    composeRule.onNodeWithContentDescription("Stop").performClick()
    composeRule.waitForIdle()
    composeRule.onNodeWithText("Stop and save?").assertExists()
    assertEquals(emptyList<Pair<String, String>>(), link.sent)
    composeRule.onNodeWithContentDescription("Cancel").performClick()
    composeRule.waitForIdle()
    assertEquals(emptyList<Pair<String, String>>(), link.sent)
  }

  @Test
  fun confirming_stop_sends_stop_once() {
    val link = FakePhoneLink(recording())
    show(link)
    composeRule.onNodeWithContentDescription("Stop").performClick()
    composeRule.waitForIdle()
    composeRule.onNodeWithContentDescription("Stop and save").performClick()
    composeRule.waitForIdle()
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
    composeRule.waitForIdle()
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
}
