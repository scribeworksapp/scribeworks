package app.scribeworks.mobile.wear

import java.util.Locale

/** The only words a watch shows about a recording (SCR-562 D4): a title for the phase, the time and the bookmark count. */
object WatchText {
  fun title(state: WatchState): String =
    when (state.phase) {
      "recording" -> "Recording"
      "paused" -> "Paused"
      else -> "Not recording"
    }

  /** "0:42", "12:34" or "1:02:03". */
  fun time(ms: Long): String {
    val totalSeconds = maxOf(ms, 0L) / 1000
    val hours = totalSeconds / 3600
    val minutes = (totalSeconds % 3600) / 60
    val seconds = totalSeconds % 60
    return if (hours > 0) {
      String.format(Locale.ROOT, "%d:%02d:%02d", hours, minutes, seconds)
    } else {
      String.format(Locale.ROOT, "%d:%02d", minutes, seconds)
    }
  }

  /** "" for none, so the screen draws nothing. */
  fun bookmarks(count: Int): String =
    when {
      count <= 0 -> ""
      count == 1 -> "1 bookmark"
      else -> "$count bookmarks"
    }
}
