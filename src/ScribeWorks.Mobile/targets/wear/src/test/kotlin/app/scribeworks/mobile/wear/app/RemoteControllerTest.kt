package app.scribeworks.mobile.wear.app

import app.scribeworks.mobile.wear.FakePhoneLink
import app.scribeworks.mobile.wear.SendResult
import app.scribeworks.mobile.wear.WatchState
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class RemoteControllerTest {
  private val recording = WatchState("recording", "rec-9", 60_000, 1_000, 2)

  @Test
  fun a_failed_send_shows_couldnt_reach_for_three_seconds_on_the_test_clock() = runTest {
    val link = FakePhoneLink().apply { nextResult = SendResult.FAILED }
    val controller = RemoteController(link, backgroundScope)

    controller.pauseOrResume(recording)
    runCurrent()
    assertEquals(Notice.CouldntReach, controller.notice)
    advanceTimeBy(2_999)
    assertEquals(Notice.CouldntReach, controller.notice)
    advanceTimeBy(2)
    assertNull(controller.notice)
  }

  @Test
  fun not_connected_shows_the_same_error_and_nothing_is_retried() = runTest {
    val link = FakePhoneLink().apply { nextResult = SendResult.NOT_CONNECTED }
    val controller = RemoteController(link, backgroundScope)

    controller.bookmark(recording)
    runCurrent()
    assertEquals(Notice.CouldntReach, controller.notice)
    advanceUntilIdle()

    assertEquals(1, link.sent.size)
  }

  @Test
  fun every_command_carries_the_recording_id_of_the_state_on_screen() = runTest {
    val link = FakePhoneLink()
    val controller = RemoteController(link, backgroundScope)

    controller.pauseOrResume(recording)
    controller.pauseOrResume(recording.copy(phase = "paused"))
    controller.bookmark(recording)
    controller.confirmStop(recording)
    runCurrent()

    assertEquals(
      listOf("pause" to "rec-9", "resume" to "rec-9", "bookmark" to "rec-9", "stop" to "rec-9"),
      link.sent,
    )
  }

  @Test
  fun stop_sends_only_on_confirm() = runTest {
    val link = FakePhoneLink()
    val controller = RemoteController(link, backgroundScope)

    controller.requestStop()
    runCurrent()
    assertEquals(true, controller.confirming)
    assertEquals(0, link.sent.size)

    controller.cancelStop()
    runCurrent()
    assertEquals(false, controller.confirming)
    assertEquals(0, link.sent.size)

    controller.requestStop()
    controller.confirmStop(recording)
    runCurrent()
    assertEquals(listOf("stop" to "rec-9"), link.sent)
    assertEquals(false, controller.confirming)
  }

  @Test
  fun a_bookmark_shows_the_next_number_for_two_seconds() = runTest {
    val controller = RemoteController(FakePhoneLink(), backgroundScope)

    controller.bookmark(recording)
    runCurrent()
    assertEquals(Notice.BookmarkAdded(3), controller.notice)
    advanceTimeBy(1_999)
    assertEquals(Notice.BookmarkAdded(3), controller.notice)
    advanceTimeBy(2)
    assertNull(controller.notice)
  }

  @Test
  fun an_older_notice_never_clears_a_newer_one() = runTest {
    val link = FakePhoneLink()
    val controller = RemoteController(link, backgroundScope)

    controller.bookmark(recording)
    runCurrent()
    advanceTimeBy(1_500)
    link.nextResult = SendResult.FAILED
    controller.pauseOrResume(recording)
    runCurrent()
    // The bookmark's two seconds are up at 2_000, but the error was shown at 1_500 and lasts until 4_500.
    advanceTimeBy(1_000)
    assertEquals(Notice.CouldntReach, controller.notice)
    advanceTimeBy(2_001)
    assertNull(controller.notice)
  }
}
