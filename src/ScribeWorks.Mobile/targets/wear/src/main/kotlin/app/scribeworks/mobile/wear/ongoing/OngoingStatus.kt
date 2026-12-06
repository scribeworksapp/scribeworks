package app.scribeworks.mobile.wear.ongoing

import app.scribeworks.mobile.wear.WatchState
import app.scribeworks.mobile.wear.WatchText

/**
 * What the watch ongoing activity says (W9). [text] is the whole line when [timerWallBaseMs] is null. With a timer, [text]
 * is the words before it ("Recording") and the clock counts up from [timerWallBaseMs], a wall-clock time.
 */
data class OngoingStatus(val text: String, val timerWallBaseMs: Long?)

/** Null for idle: nothing to show. Never a title, a person or a transcript (SCR-562 D4). */
fun ongoingStatus(state: WatchState): OngoingStatus? =
  when (state.phase) {
    "recording" -> OngoingStatus(WatchText.title(state), state.sentAtMs - state.elapsedMs)
    "paused" -> OngoingStatus("${WatchText.title(state)} · ${WatchText.time(state.elapsedMs)}", null)
    else -> null
  }

/**
 * Status.StopwatchPart counts from SystemClock.elapsedRealtime(), not from the wall clock, so move the wall-clock base
 * onto that time base.
 */
fun elapsedRealtimeBase(wallBaseMs: Long, nowWallMs: Long, nowElapsedRealtimeMs: Long): Long =
  nowElapsedRealtimeMs - (nowWallMs - wallBaseMs)

/**
 * The wall-clock base for the timer, never later than `nowWallMs - elapsedMs`. When the phone's clock is ahead of the
 * watch's, `sentAtMs - elapsedMs` would show less than the elapsed time, which C1 forbids as a display minimum.
 */
fun clampedWallBase(sentAtMs: Long, elapsedMs: Long, nowWallMs: Long): Long = minOf(nowWallMs, sentAtMs) - elapsedMs
