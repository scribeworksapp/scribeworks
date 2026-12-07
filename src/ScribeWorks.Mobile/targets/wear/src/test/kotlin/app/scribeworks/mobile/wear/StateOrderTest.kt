package app.scribeworks.mobile.wear

import org.junit.Assert.assertSame
import org.junit.Test

/**
 * Each test pins one line of StateOrder.apply, and fails if that line is removed or loosened:
 *  - first_state_after_null_is_taken: the `current == null` line (without it `current.sentAtMs` throws).
 *  - newer_state_replaces: the `incoming.sentAtMs > current.sentAtMs` line (without it the current state always wins).
 *  - older_state_is_ignored: the same line's `>` (always taking the incoming state returns the older one).
 *  - equal_state_is_ignored: `>` becoming `>=` (a duplicate would replace the current state; assertSame sees it).
 *  - exactly_ten_minutes_older_is_ignored: the window's `>` becoming `>=`.
 *  - more_than_ten_minutes_older_is_taken: the clock-reset line (without it the old state is never replaced).
 *  - a_late_state_cannot_overwrite_a_newer_idle: the ordering as it matters, a delayed recording after an idle.
 */
class StateOrderTest {
  private val tenMinutes = StateOrder.CLOCK_RESET_WINDOW_MS

  private fun state(sentAtMs: Long, phase: String = "recording") =
    WatchState(phase, "r1", 1000, sentAtMs, 0)

  @Test
  fun first_state_after_null_is_taken() {
    val incoming = state(1_000)
    assertSame(incoming, StateOrder.apply(null, incoming))
  }

  @Test
  fun newer_state_replaces() {
    val current = state(1_000)
    val incoming = state(1_001)
    assertSame(incoming, StateOrder.apply(current, incoming))
  }

  @Test
  fun older_state_is_ignored() {
    val current = state(2_000)
    assertSame(current, StateOrder.apply(current, state(1_999)))
  }

  @Test
  fun equal_state_is_ignored() {
    val current = state(2_000)
    assertSame(current, StateOrder.apply(current, state(2_000, phase = "paused")))
  }

  @Test
  fun exactly_ten_minutes_older_is_ignored() {
    val current = state(tenMinutes + 5_000)
    assertSame(current, StateOrder.apply(current, state(5_000)))
  }

  @Test
  fun more_than_ten_minutes_older_is_taken() {
    val current = state(tenMinutes + 5_001)
    val incoming = state(5_000)
    assertSame(incoming, StateOrder.apply(current, incoming))
  }

  @Test
  fun a_late_state_cannot_overwrite_a_newer_idle() {
    val idle = state(9_000, phase = "idle")
    assertSame(idle, StateOrder.apply(idle, state(8_000, phase = "recording")))
  }
}
