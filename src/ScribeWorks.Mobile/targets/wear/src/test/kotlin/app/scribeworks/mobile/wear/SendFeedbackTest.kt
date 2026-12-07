package app.scribeworks.mobile.wear

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class SendFeedbackTest {
  private fun watch(phase: String = "recording", id: String = "r1", bookmarks: Int = 2) =
    WatchState(phase, id, 2_052_000L, 1_000_000L, bookmarks)

  private fun run(vararg events: FeedbackEvent): FeedbackState =
    events.fold(FeedbackState()) { state, event -> SendFeedback.reduce(state, event).first }

  private fun started() = FeedbackEvent.PhoneState(watch(), nowMs = 1_000_000L)

  @Test
  fun a_bookmark_shows_added_with_the_new_count_when_the_next_state_arrives() {
    val state =
      run(
        started(),
        FeedbackEvent.Tap(1, "bookmark", "r1", 2),
        FeedbackEvent.Reply(1, SendResult.SENT),
        FeedbackEvent.PhoneState(watch(bookmarks = 3), nowMs = 1_001_000L),
      )
    assertEquals(Notice.BookmarkAdded(3), state.notice)
    assertEquals("Bookmark 3 added", SendFeedback.text(state.notice!!))
    assertEquals(2_000L, SendFeedback.noticeDurationMs(state.notice!!))
  }

  @Test
  fun a_sent_reply_alone_shows_nothing() {
    val state = run(started(), FeedbackEvent.Tap(1, "bookmark", "r1", 2), FeedbackEvent.Reply(1, SendResult.SENT))
    assertNull(state.notice)
  }

  @Test
  fun a_stop_shows_saved_for_two_seconds_when_the_phone_goes_idle() {
    val state =
      run(
        started(),
        FeedbackEvent.Tap(1, "stop", "r1", 2),
        FeedbackEvent.PhoneState(watch(phase = "idle", id = ""), nowMs = 1_002_000L),
      )
    assertEquals(Notice.Saved, state.notice)
    assertEquals("Saved", SendFeedback.text(Notice.Saved))
    assertEquals(2_000L, SendFeedback.noticeDurationMs(Notice.Saved))
  }

  @Test
  fun a_failed_or_unconnected_send_shows_couldnt_reach_for_three_seconds() {
    for (outcome in listOf(SendResult.FAILED, SendResult.NOT_CONNECTED)) {
      val state = run(started(), FeedbackEvent.Tap(1, "bookmark", "r1", 2), FeedbackEvent.Reply(1, outcome))
      assertEquals(Notice.CouldntReach, state.notice)
      assertEquals(emptyMap<Int, PendingSend>(), state.pending)
    }
    assertEquals("Couldn't reach your phone", SendFeedback.text(Notice.CouldntReach))
    assertEquals(3_000L, SendFeedback.noticeDurationMs(Notice.CouldntReach))
  }

  @Test
  fun a_newer_notice_replaces_an_older_one_and_the_old_timer_cannot_clear_it() {
    val first = run(started(), FeedbackEvent.Tap(1, "pause", "r1", 2), FeedbackEvent.Reply(1, SendResult.FAILED))
    val oldSeq = first.noticeSeq
    val second =
      listOf(
          FeedbackEvent.Tap(2, "bookmark", "r1", 2),
          FeedbackEvent.PhoneState(watch(bookmarks = 3), nowMs = 1_001_000L),
        )
        .fold(first) { state, event -> SendFeedback.reduce(state, event).first }
    assertEquals(Notice.BookmarkAdded(3), second.notice)
    assertEquals(second, SendFeedback.reduce(second, FeedbackEvent.NoticeExpired(oldSeq)).first)
    assertNull(SendFeedback.reduce(second, FeedbackEvent.NoticeExpired(second.noticeSeq)).first.notice)
  }

  @Test
  fun a_timeout_drops_only_its_own_pending_send_with_no_notice() {
    val state =
      run(started(), FeedbackEvent.Tap(1, "bookmark", "r1", 2), FeedbackEvent.Tap(2, "bookmark", "r1", 2), FeedbackEvent.Timeout(1))
    assertEquals(setOf(2), state.pending.keys)
    assertNull(state.notice)
  }

  @Test
  fun a_state_of_another_recording_drops_the_pending_send() {
    val state =
      run(started(), FeedbackEvent.Tap(1, "bookmark", "r1", 2), FeedbackEvent.PhoneState(watch(id = "r2", bookmarks = 5), nowMs = 1_001_000L))
    assertEquals(emptyMap<Int, PendingSend>(), state.pending)
    assertNull(state.notice)
  }

  @Test
  fun confirming_stop_stops_the_recording_the_dialog_was_opened_for_while_it_is_still_current() {
    val opened = run(started(), FeedbackEvent.StopConfirmOpened("r1"), FeedbackEvent.PhoneState(watch(bookmarks = 3), nowMs = 1_001_000L))
    val (next, effect) = SendFeedback.reduce(opened, FeedbackEvent.StopConfirmed)
    assertEquals(FeedbackEffect.SendStop("r1"), effect)
    assertNull(next.stopRecordingId)
    assertNull(SendFeedback.reduce(next, FeedbackEvent.StopConfirmed).second)
  }

  @Test
  fun an_idle_state_closes_the_stop_dialog_and_nothing_stops_later() {
    val state = run(started(), FeedbackEvent.StopConfirmOpened("r1"), FeedbackEvent.PhoneState(watch(phase = "idle", id = ""), nowMs = 1_001_000L))
    assertNull(state.stopRecordingId)
    assertNull(SendFeedback.reduce(state, FeedbackEvent.StopConfirmed).second)
  }

  @Test
  fun a_state_of_another_recording_closes_the_stop_dialog() {
    val state = run(started(), FeedbackEvent.StopConfirmOpened("r1"), FeedbackEvent.PhoneState(watch(id = "r2"), nowMs = 1_001_000L))
    assertNull(state.stopRecordingId)
    assertNull(SendFeedback.reduce(state, FeedbackEvent.StopConfirmed).second)
  }

  @Test
  fun a_state_of_the_same_recording_keeps_the_stop_dialog_open() {
    val state = run(started(), FeedbackEvent.StopConfirmOpened("r1"), FeedbackEvent.PhoneState(watch(bookmarks = 3), nowMs = 1_001_000L))
    assertEquals("r1", state.stopRecordingId)
  }

  @Test
  fun cancelling_closes_the_stop_dialog() {
    val state = run(started(), FeedbackEvent.StopConfirmOpened("r1"), FeedbackEvent.StopCancelled)
    assertNull(state.stopRecordingId)
  }

  @Test
  fun the_timer_start_never_shows_less_than_elapsed() {
    assertEquals(-4_000L, SendFeedback.timerStartMs(5_000L, sentAtMs = 2_000L, nowMs = 1_000L))
    assertEquals(-3_000L, SendFeedback.timerStartMs(5_000L, sentAtMs = 2_000L, nowMs = 5_000L))
  }
}
