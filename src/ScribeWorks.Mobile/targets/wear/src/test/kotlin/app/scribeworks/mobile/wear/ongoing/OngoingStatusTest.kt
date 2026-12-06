package app.scribeworks.mobile.wear.ongoing

import app.scribeworks.mobile.wear.WatchState
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class OngoingStatusTest {
  private fun state(phase: String, elapsedMs: Long = 0, sentAtMs: Long = 0) = WatchState(phase, "r1", elapsedMs, sentAtMs, 2)

  @Test
  fun recordingCountsFromSentAtMinusElapsed() {
    val status = ongoingStatus(state("recording", elapsedMs = 34_000, sentAtMs = 100_000))!!
    assertEquals("Recording", status.text)
    assertEquals(66_000L, status.timerWallBaseMs)
  }

  @Test
  fun pausedShowsFrozenTimeWithoutTimer() {
    val status = ongoingStatus(state("paused", elapsedMs = 754_000, sentAtMs = 900_000))!!
    assertEquals("Paused · 12:34", status.text)
    assertNull(status.timerWallBaseMs)
  }

  @Test
  fun idleHasNoStatus() {
    assertNull(ongoingStatus(state("idle")))
  }

  @Test
  fun wallBaseMovesOntoTheElapsedRealtimeBase() {
    // The recording began 30 s of wall time ago, and the device has been up 1000 s.
    assertEquals(970_000L, elapsedRealtimeBase(wallBaseMs = 70_000, nowWallMs = 100_000, nowElapsedRealtimeMs = 1_000_000))
  }
}
