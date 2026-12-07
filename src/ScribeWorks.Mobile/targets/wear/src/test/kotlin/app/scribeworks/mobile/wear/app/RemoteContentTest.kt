package app.scribeworks.mobile.wear.app

import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.ui.test.assertContentDescriptionEquals
import androidx.compose.ui.test.assertDoesNotExist
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import app.scribeworks.mobile.wear.FakePhoneLink
import app.scribeworks.mobile.wear.LinkState
import app.scribeworks.mobile.wear.SendResult
import app.scribeworks.mobile.wear.WatchState
import app.scribeworks.mobile.wear.WearTheme
import kotlinx.coroutines.flow.emptyFlow
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w225dp-h225dp-round-xhdpi")
class RemoteContentTest {
  @get:Rule val composeRule = createComposeRule()

  private val recording = WatchState("recording", "rec-1", 2_052_000, 1_000, 2)
  private val paused = recording.copy(phase = "paused")
  private val idle = WatchState("idle", "", 0, 0, 0)

  private fun content(
    link: LinkState,
    nowMs: Long = 1_000,
    notice: Notice? = null,
    confirming: Boolean = false,
  ) {
    composeRule.setContent {
      WearTheme {
        RemoteContent(link, nowMs, notice, confirming, FixedTimeSource("10:42"), {}, {}, {}, {}, {})
      }
    }
  }

  private fun screen(link: FakePhoneLink) {
    composeRule.setContent {
      WearTheme { RemoteScreen(link, now = { 1_000 }, timeSource = FixedTimeSource("10:42"), ticks = emptyFlow()) }
    }
  }

  @Test
  fun recording_shows_three_enabled_buttons_the_title_the_time_and_the_bookmarks() {
    content(LinkState.Connected(recording))

    composeRule.onNodeWithTag("title").assertTextEquals("Recording")
    composeRule.onNodeWithTag("time").assertTextEquals("34:12")
    composeRule.onNodeWithTag("line").assertTextEquals("2 bookmarks")
    composeRule.onNodeWithTag("pause").assertIsEnabled().assertContentDescriptionEquals("Pause")
    composeRule.onNodeWithTag("bookmark").assertIsEnabled()
    composeRule.onNodeWithTag("stop").assertIsEnabled()
  }

  @Test
  fun the_time_moves_with_the_clock_while_recording() {
    val now = mutableLongStateOf(1_000)
    composeRule.setContent {
      WearTheme {
        RemoteContent(
          LinkState.Connected(recording), now.longValue, null, false, FixedTimeSource("10:42"), {}, {}, {}, {}, {},
        )
      }
    }
    composeRule.onNodeWithTag("time").assertTextEquals("34:12")

    now.longValue = 4_000
    composeRule.waitForIdle()

    composeRule.onNodeWithTag("time").assertTextEquals("34:15")
  }

  @Test
  fun paused_shows_resume_and_a_frozen_time() {
    content(LinkState.Connected(paused), nowMs = 90_000)

    composeRule.onNodeWithTag("title").assertTextEquals("Paused")
    composeRule.onNodeWithTag("time").assertTextEquals("34:12")
    composeRule.onNodeWithTag("pause").assertContentDescriptionEquals("Resume")
  }

  @Test
  fun idle_has_no_buttons_and_says_to_start_on_the_phone() {
    content(LinkState.Connected(idle))

    composeRule.onNodeWithTag("title").assertTextEquals("Not recording")
    composeRule.onNodeWithTag("line").assertTextEquals("Start on your phone")
    composeRule.onNodeWithTag("pause").assertDoesNotExist()
    composeRule.onNodeWithTag("bookmark").assertDoesNotExist()
    composeRule.onNodeWithTag("stop").assertDoesNotExist()
  }

  @Test
  fun not_connected_disables_the_buttons_and_hides_the_time() {
    content(LinkState.NotConnected)

    composeRule.onNodeWithTag("title").assertTextEquals("Phone not connected")
    composeRule.onNodeWithTag("time").assertTextEquals("--:--")
    composeRule.onNodeWithTag("pause").assertIsNotEnabled()
    composeRule.onNodeWithTag("bookmark").assertIsNotEnabled()
    composeRule.onNodeWithTag("stop").assertIsNotEnabled()
  }

  @Test
  fun stop_then_cancel_sends_nothing() {
    val link = FakePhoneLink(LinkState.Connected(recording))
    screen(link)

    composeRule.onNodeWithTag("stop").performClick()
    composeRule.onNodeWithTag("confirm-title").assertTextEquals("Stop and save?")
    composeRule.onNodeWithTag("confirm-summary").assertTextEquals("34:12 · 2 bookmarks")
    composeRule.onNodeWithTag("cancel").performClick()

    composeRule.waitForIdle()
    composeRule.onNodeWithTag("stop").assertIsDisplayed()
    assertEquals(emptyList<Pair<String, String>>(), link.sent)
  }

  @Test
  fun stop_then_confirm_sends_stop_once_with_the_recording_id() {
    val link = FakePhoneLink(LinkState.Connected(recording))
    screen(link)

    composeRule.onNodeWithTag("stop").performClick()
    composeRule.onNodeWithTag("confirm").performClick()

    composeRule.waitForIdle()
    assertEquals(listOf("stop" to "rec-1"), link.sent)
  }

  @Test
  fun bookmark_sends_bookmark_and_shows_the_feedback() {
    val link = FakePhoneLink(LinkState.Connected(recording))
    screen(link)
    composeRule.mainClock.autoAdvance = false

    composeRule.onNodeWithTag("bookmark").performClick()

    composeRule.mainClock.advanceTimeBy(100)
    assertEquals(listOf("bookmark" to "rec-1"), link.sent)
    composeRule.onNodeWithTag("line").assertTextEquals("Bookmark 3 added")
  }

  @Test
  fun a_failed_send_shows_the_error_on_screen() {
    val link = FakePhoneLink(LinkState.Connected(recording)).apply { nextResult = SendResult.FAILED }
    screen(link)
    composeRule.mainClock.autoAdvance = false

    composeRule.onNodeWithTag("pause").performClick()

    composeRule.mainClock.advanceTimeBy(100)
    composeRule.onNodeWithTag("line").assertTextEquals("Couldn't reach your phone")
  }
}
