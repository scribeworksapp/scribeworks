package app.scribeworks.mobile.wear

/** What the watch screen says after a tap, as a pure reducer: a port of targets/watch/SendFeedback.swift, with no Android imports. */
sealed interface Notice {
  data class BookmarkAdded(val count: Int) : Notice

  data object Saved : Notice

  data object CouldntReach : Notice
}

/** A Bookmark or Stop that was sent and has not yet been confirmed by a state from the phone. */
data class PendingSend(val kind: Kind, val recordingId: String, val bookmarkCount: Int) {
  enum class Kind { BOOKMARK, STOP }
}

data class FeedbackState(
  /** Pending sends by command id. A reply or timeout changes only its own entry. */
  val pending: Map<Int, PendingSend> = emptyMap(),
  /** The recording the Stop dialog was opened for; confirming stops that one, even if another has started since. */
  val stopRecordingId: String? = null,
  val notice: Notice? = null,
  /** Bumped for every new notice, so an old notice timer can't clear a newer notice. */
  val noticeSeq: Int = 0,
  /** The C1 timer base of the latest state, fixed when that state arrived. */
  val timerStartMs: Long? = null,
  /** The recording id of the latest phone state (empty when idle); null before any state arrives. */
  val currentRecordingId: String? = null,
)

sealed interface FeedbackEvent {
  data class Tap(val id: Int, val command: String, val recordingId: String, val bookmarkCount: Int) : FeedbackEvent

  data class Reply(val id: Int, val outcome: SendResult) : FeedbackEvent

  data class PhoneState(val state: WatchState, val nowMs: Long) : FeedbackEvent

  data class Timeout(val id: Int) : FeedbackEvent

  data class NoticeExpired(val seq: Int) : FeedbackEvent

  data class StopConfirmOpened(val recordingId: String) : FeedbackEvent

  data object StopConfirmed : FeedbackEvent

  data object StopCancelled : FeedbackEvent
}

sealed interface FeedbackEffect {
  /** The screen sends "stop" for this recording (through a `Tap` event with a fresh id). */
  data class SendStop(val recordingId: String) : FeedbackEffect
}

object SendFeedback {
  const val NOTICE_MS = 2_000L
  const val COULDNT_REACH_MS = 3_000L
  const val PENDING_TIMEOUT_MS = 3_000L

  fun noticeDurationMs(notice: Notice): Long = if (notice == Notice.CouldntReach) COULDNT_REACH_MS else NOTICE_MS

  fun text(notice: Notice): String =
    when (notice) {
      is Notice.BookmarkAdded -> "Bookmark ${notice.count} added"
      Notice.Saved -> "Saved"
      Notice.CouldntReach -> "Couldn't reach your phone"
    }

  fun reduce(state: FeedbackState, event: FeedbackEvent): Pair<FeedbackState, FeedbackEffect?> =
    when (event) {
      is FeedbackEvent.Tap -> {
        val current = state.currentRecordingId
        // Only tracked while it targets the current recording.
        if (current != null && current != event.recordingId) {
          state to null
        } else {
          val kind =
            when (event.command) {
              "bookmark" -> PendingSend.Kind.BOOKMARK
              "stop" -> PendingSend.Kind.STOP
              else -> null
            }
          if (kind == null) state to null
          else state.copy(pending = state.pending + (event.id to PendingSend(kind, event.recordingId, event.bookmarkCount))) to null
        }
      }

      is FeedbackEvent.Reply ->
        // SENT only means the phone replied (it also replies ok to a command it ignored), so it shows nothing.
        // Only a failed send shows a notice, and it drops only its own pending entry.
        when (event.outcome) {
          SendResult.SENT -> state to null
          SendResult.FAILED, SendResult.NOT_CONNECTED ->
            show(state.copy(pending = state.pending - event.id), Notice.CouldntReach) to null
        }

      is FeedbackEvent.PhoneState -> phoneState(state, event.state, event.nowMs) to null

      // No matching state in time: drop that entry, with no notice.
      is FeedbackEvent.Timeout -> state.copy(pending = state.pending - event.id) to null

      is FeedbackEvent.NoticeExpired -> (if (event.seq == state.noticeSeq) state.copy(notice = null) else state) to null

      is FeedbackEvent.StopConfirmOpened -> state.copy(stopRecordingId = event.recordingId) to null

      FeedbackEvent.StopCancelled -> state.copy(stopRecordingId = null) to null

      FeedbackEvent.StopConfirmed -> {
        val id = state.stopRecordingId
        if (id == null) state to null else state.copy(stopRecordingId = null) to FeedbackEffect.SendStop(id)
      }
    }

  private fun phoneState(state: FeedbackState, watch: WatchState, nowMs: Long): FeedbackState {
    var pending = state.pending
    var found: Notice? = null
    for ((id, entry) in state.pending.toSortedMap()) {
      if (watch.phase == "idle") {
        pending = pending - id
        if (entry.kind == PendingSend.Kind.STOP) found = Notice.Saved
      } else if (entry.recordingId != watch.recordingId) {
        // A state of a different recording drops the pending send: it targeted a recording that is gone.
        pending = pending - id
      } else if (entry.kind == PendingSend.Kind.BOOKMARK && watch.bookmarkCount > entry.bookmarkCount) {
        pending = pending - id
        if (found != Notice.Saved) found = Notice.BookmarkAdded(watch.bookmarkCount)
      }
    }
    // The Stop dialog was opened for a recording that has ended or been replaced: close it, so a later recording never
    // opens into it and confirming can't stop a stale one.
    val staleStop = watch.phase == "idle" || (state.stopRecordingId != null && state.stopRecordingId != watch.recordingId)
    val next =
      state.copy(
        pending = pending,
        stopRecordingId = if (staleStop) null else state.stopRecordingId,
        currentRecordingId = watch.recordingId,
        timerStartMs = timerStartMs(watch.elapsedMs, watch.sentAtMs, nowMs),
      )
    return if (found != null) show(next, found) else next
  }

  private fun show(state: FeedbackState, notice: Notice): FeedbackState =
    state.copy(notice = notice, noticeSeq = state.noticeSeq + 1)

  /** C1: the instant the timer started on the watch's clock, so the displayed time is never less than `elapsedMs`. A watch clock behind `sentAtMs` adds nothing. */
  fun timerStartMs(elapsedMs: Long, sentAtMs: Long, nowMs: Long): Long = minOf(nowMs, sentAtMs) - elapsedMs
}
