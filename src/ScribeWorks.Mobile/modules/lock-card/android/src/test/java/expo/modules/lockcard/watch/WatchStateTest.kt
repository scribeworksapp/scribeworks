package expo.modules.lockcard.watch

import org.junit.Assert.assertEquals
import org.junit.Test

class WatchStateTest {
  private fun status(phase: String, id: String?, elapsedMs: Any, bookmarks: Int) = mapOf(
    "phase" to phase,
    "id" to id,
    "elapsedMs" to elapsedMs,
    "meteringDb" to -30.0,
    "bookmarkCount" to bookmarks,
  )

  @Test
  fun `a recording status maps to a recording state with its id`() {
    val state = WatchState.fromStatus(status("recording", "X", 754_000L, 2), 1_765_027_800_000)
    assertEquals(WatchState("recording", "X", 754_000, 1_765_027_800_000, 2), state)
  }

  @Test
  fun `a paused status maps to a paused state`() {
    val state = WatchState.fromStatus(status("paused", "X", 112_000, 0), 5)
    assertEquals(WatchState("paused", "X", 112_000, 5, 0), state)
  }

  @Test
  fun `the idle status maps to idle with no id and zeroes`() {
    val idle = mapOf("phase" to "idle", "id" to null, "elapsedMs" to 0, "meteringDb" to null, "bookmarkCount" to 0)
    assertEquals(WatchState("idle", "", 0, 9, 0), WatchState.fromStatus(idle, 9))
  }
}
