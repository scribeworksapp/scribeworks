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

  private var noticeJob: Job? = null

  fun requestStop() {
    confirming = true
  }

  fun cancelStop() {
    confirming = false
  }

  fun pauseOrResume(state: WatchState) {
    send(if (state.phase == "paused") "resume" else "pause", state) {}
  }

  fun bookmark(state: WatchState) {
    send("bookmark", state) { show(Notice.BookmarkAdded(state.bookmarkCount + 1), FEEDBACK_MS) }
  }

  fun confirmStop(state: WatchState) {
    confirming = false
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
    const val FEEDBACK_MS = 2_000L
    const val REACH_MS = 3_000L
  }
}
