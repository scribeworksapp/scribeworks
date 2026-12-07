package app.scribeworks.mobile.wear.app

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import app.scribeworks.mobile.wear.PhoneLink
import app.scribeworks.mobile.wear.SendResult
import app.scribeworks.mobile.wear.WatchState
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** What the line under the time says for a moment after something happened. */
sealed interface Notice {
  data class BookmarkAdded(val number: Int) : Notice

  data object CouldntReach : Notice

  data object Saved : Notice
}

/**
 * The screen's behaviour: which command goes out, the Stop confirm and the short notices. Every command is sent once and
 * never retried (SCR-562 D11); a failed send shows [Notice.CouldntReach] for [REACH_MS].
 */
class RemoteController(private val link: PhoneLink, private val scope: CoroutineScope) {
  var confirming by mutableStateOf(false)
    private set

  var notice by mutableStateOf<Notice?>(null)
    private set

  /** The C1 timer start of the latest phone state, on the watch's clock; null before any state arrives. */
  var timerStartMs by mutableStateOf<Long?>(null)
    private set

  private var noticeJob: Job? = null

  /** The recording the Stop prompt was opened for. Confirming never stops a different one. */
  private var stopRecordingId: String? = null

  /** Opens the Stop prompt for the recording on screen. */
  fun requestStop(state: WatchState) {
    stopRecordingId = state.recordingId
    confirming = true
  }

  fun cancelStop() {
    stopRecordingId = null
    confirming = false
  }

  /** True while the prompt is open for [state]'s own recording, so a new recording never opens into it. */
  fun isConfirming(state: WatchState?): Boolean =
    confirming && state != null && state.phase != "idle" && state.recordingId == stopRecordingId

  /**
   * A state arrived from the phone at [nowMs] on the watch's clock. Closes the Stop prompt if the recording it was
   * opened for has ended or been replaced, and fixes the timer start for this state.
   */
  fun onPhoneState(state: WatchState, nowMs: Long) {
    if (confirming && !isConfirming(state)) cancelStop()
    timerStartMs = timerStartMs(state.elapsedMs, state.sentAtMs, nowMs)
  }

  fun pauseOrResume(state: WatchState) {
    send(if (state.phase == "paused") "resume" else "pause", state) {}
  }

  fun bookmark(state: WatchState) {
    send("bookmark", state) { show(Notice.BookmarkAdded(state.bookmarkCount + 1), FEEDBACK_MS) }
  }

  fun confirmStop(state: WatchState) {
    val target = stopRecordingId
    cancelStop()
    // The prompt was opened for another recording: it ended or was replaced, so there is nothing to confirm.
    if (target != null && target != state.recordingId) return
    send("stop", state) { show(Notice.Saved, FEEDBACK_MS) }
  }

  private fun send(command: String, state: WatchState, onSent: () -> Unit) {
    scope.launch {
      when (link.send(command, state.recordingId)) {
        SendResult.SENT -> onSent()
        SendResult.NOT_CONNECTED,
        SendResult.FAILED -> show(Notice.CouldntReach, REACH_MS)
      }
    }
  }

  private fun show(next: Notice, ms: Long) {
    noticeJob?.cancel()
    notice = next
    noticeJob =
      scope.launch {
        delay(ms)
        notice = null
      }
  }

  companion object {
    /**
     * C1: the instant the timer started, on the watch's clock: `min(now, sentAtMs) - elapsedMs`. A watch clock behind the
     * phone's adds nothing, so the shown time is never below `elapsedMs`.
     */
    fun timerStartMs(elapsedMs: Long, sentAtMs: Long, nowMs: Long): Long = minOf(nowMs, sentAtMs) - elapsedMs

    /** The time on screen. [startMs] is the controller's [timerStartMs]; null (no arrival seen yet) falls back to the state. */
    fun shownMs(state: WatchState, startMs: Long?, nowMs: Long): Long =
      when {
        state.phase != "recording" -> state.elapsedMs
        startMs != null -> maxOf(nowMs, startMs) - startMs
        else -> state.elapsedMs + maxOf(0L, nowMs - state.sentAtMs)
      }

    const val FEEDBACK_MS = 2_000L
    const val REACH_MS = 3_000L
  }
}
