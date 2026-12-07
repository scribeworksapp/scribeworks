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

    controller.requestStop(recording)
    runCurrent()
    assertEquals(true, controller.confirming)
    assertEquals(0, link.sent.size)

    controller.cancelStop()
    runCurrent()
    assertEquals(false, controller.confirming)
    assertEquals(0, link.sent.size)

    controller.requestStop(recording)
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

  // SCR-838 fix (a): a Stop prompt left open must not come back with the next recording.
  @Test
  fun a_stop_prompt_closes_when_the_recording_ends_and_does_not_return_with_the_next_one() = runTest {
    val link = FakePhoneLink()
    val controller = RemoteController(link, backgroundScope)
    controller.requestStop(recording)
    assertEquals(true, controller.isConfirming(recording))

    controller.onPhoneState(WatchState("idle", "", 0, 2_000, 0), nowMs = 2_000)
    assertEquals(false, controller.confirming)
    // The old target is gone: a later state of the same recording id must not reopen the prompt.
    assertEquals(false, controller.isConfirming(recording))

    val next = WatchState("recording", "rec-10", 0, 3_000, 0)
    controller.onPhoneState(next, nowMs = 3_000)
    assertEquals(false, controller.isConfirming(next))
    controller.confirmStop(next)
    runCurrent()
    // Only an explicit confirm sends, and it carries the new recording's id, never the stale one.
    assertEquals(listOf("stop" to "rec-10"), link.sent)
  }

  @Test
  fun a_stop_prompt_closes_when_a_state_of_another_recording_arrives() = runTest {
    val controller = RemoteController(FakePhoneLink(), backgroundScope)
    controller.requestStop(recording)

    val other = recording.copy(recordingId = "rec-10")
    controller.onPhoneState(other, nowMs = 2_000)

    assertEquals(false, controller.confirming)
    assertEquals(false, controller.isConfirming(other))
  }

  @Test
  fun a_stop_prompt_stays_open_for_a_newer_state_of_the_same_recording() = runTest {
    val controller = RemoteController(FakePhoneLink(), backgroundScope)
    controller.requestStop(recording)

    val later = recording.copy(elapsedMs = 61_000, sentAtMs = 2_000, bookmarkCount = 3)
    controller.onPhoneState(later, nowMs = 2_000)

    assertEquals(true, controller.isConfirming(later))
  }

  // SCR-838 fix (b): contract C1, timer base = min(now, sentAtMs) - elapsedMs.
  @Test
  fun a_new_state_never_shows_less_than_its_elapsed_time() = runTest {
    val controller = RemoteController(FakePhoneLink(), backgroundScope)
    // The phone sent this at 10 s, but the watch clock reads 4 s when it arrives.
    val state = WatchState("recording", "rec-9", 60_000, 10_000, 0)
    controller.onPhoneState(state, nowMs = 4_000)

    assertEquals(60_000L, RemoteController.shownMs(state, controller.timerStartMs, nowMs = 4_000))
    assertEquals(62_000L, RemoteController.shownMs(state, controller.timerStartMs, nowMs = 6_000))
  }

  @Test
  fun a_state_that_arrives_between_ticks_restarts_the_timer_from_its_own_elapsed_time() = runTest {
    val controller = RemoteController(FakePhoneLink(), backgroundScope)
    controller.onPhoneState(WatchState("recording", "rec-9", 10_000, 1_000, 0), nowMs = 1_000)
    // Arrives at 1.5 s on a watch clock that is behind the phone's 2 s: the old base would show 19.5 s here.
    val fresh = WatchState("recording", "rec-9", 20_000, 2_000, 0)
    controller.onPhoneState(fresh, nowMs = 1_500)

    assertEquals(20_000L, RemoteController.shownMs(fresh, controller.timerStartMs, nowMs = 1_500))
    assertEquals(20_500L, RemoteController.shownMs(fresh, controller.timerStartMs, nowMs = 2_000))
    // Not the first state's start (which would read 10.5 s at 1.5 s).
    assertEquals(21_000L, RemoteController.shownMs(fresh, controller.timerStartMs, nowMs = 2_500))
  }

  // SCR-838: confirming never stops a recording other than the one the prompt was opened for.
  @Test
  fun confirming_a_prompt_opened_for_another_recording_sends_nothing() = runTest {
    val link = FakePhoneLink()
    val controller = RemoteController(link, backgroundScope)
    controller.requestStop(recording)

    controller.confirmStop(recording.copy(recordingId = "rec-10"))
    runCurrent()

    assertEquals(emptyList<Pair<String, String>>(), link.sent)
    assertEquals(false, controller.confirming)
  }

  @Test
  fun a_paused_time_is_fixed_and_a_clock_behind_the_phone_adds_nothing_before_the_first_arrival() {
    val paused = recording.copy(phase = "paused")
    assertEquals(60_000L, RemoteController.shownMs(paused, startMs = null, nowMs = 99_000))
    assertEquals(60_000L, RemoteController.shownMs(recording, startMs = null, nowMs = 0))
  }
}
