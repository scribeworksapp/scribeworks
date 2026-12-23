package expo.modules.lockcard

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.abs

class LiveCopyClockTest {
  @Test
  fun `the fill depends only on the time since the recorder ran, wherever the clock stands`() {
    // The recording was reserved 800 ms before rec.start() returned; the controller only ever passes the later time.
    val early = LiveCopyClock.gapSamples(LiveCopyClock.begin(1_800), 1_840, 0)
    val late = LiveCopyClock.gapSamples(LiveCopyClock.begin(901_800), 901_840, 0)
    assertEquals(40 * 16L, early)
    assertEquals(early, late)
  }

  @Test
  fun `a late first sample is filled with zeros`() {
    assertEquals(450 * 16L, LiveCopyClock.gapSamples(LiveCopyClock.begin(1_000), 1_450, 0))
  }

  @Test
  fun `a first sample at the same moment needs no zeros`() {
    assertEquals(0L, LiveCopyClock.gapSamples(LiveCopyClock.begin(1_000), 1_000, 0))
  }

  @Test
  fun `a microphone clock 0,01 percent off for three hours is not drift when both files agree`() {
    val wallMs = 10_800_000L
    val micMs = wallMs + wallMs / 10_000
    val written = micMs * 16
    assertTrue(abs(LiveCopyClock.lengthMs(written) - wallMs) > 500)
    assertFalse(LiveCopyClock.drifted(true, LiveCopyClock.lengthMs(written), micMs))
  }

  @Test
  fun `a pause adds nothing and the gap after it is filled`() {
    val running = LiveCopyClock.begin(1_000)
    val paused = LiveCopyClock.pause(running, 11_000)
    assertFalse(paused.running)
    assertEquals(10_000L, paused.mainBeforeMs)
    val resumed = LiveCopyClock.resume(paused, 16_000)
    assertTrue(resumed.running)
    assertEquals(10_000L, resumed.mainBeforeMs)
    // The last read ended at the pause, 10000 ms recorded; the microphone gives its first sample 50 ms after the resume.
    assertEquals(50 * 16L, LiveCopyClock.gapSamples(resumed, 16_050, 10_000))
    // A last read that ran 50 ms past the pause is taken back, in samples.
    assertEquals(-50 * 16L, LiveCopyClock.gapSamples(resumed, 16_050, 10_100))
  }

  @Test
  fun `a second pause keeps adding only the recorded time`() {
    var s = LiveCopyClock.begin(0)
    s = LiveCopyClock.pause(s, 4_000)
    s = LiveCopyClock.resume(s, 9_000)
    s = LiveCopyClock.pause(s, 12_000)
    assertEquals(7_000L, s.mainBeforeMs)
    assertEquals(3, s.seq)
  }

  @Test
  fun `pausing a paused copy or resuming a running one changes nothing`() {
    val running = LiveCopyClock.begin(0)
    assertEquals(running, LiveCopyClock.resume(running, 5))
    val paused = LiveCopyClock.pause(running, 10)
    assertEquals(paused, LiveCopyClock.pause(paused, 20))
  }

  @Test
  fun `readyMs only grows, in steps of 30 s`() {
    var written = 0L
    var announced = 0L
    val steps = ArrayList<Long>()
    while (written < 5 * 60_000 * 16L) {
      written += 1_600
      val next = LiveCopyClock.readyAdvance(written, announced)
      if (next != null) {
        steps.add(next)
        announced = next
      }
    }
    assertEquals((1..10).map { it * 30_000L }, steps)
  }

  @Test
  fun `nothing is ready before the first 30 s and a smaller count never lowers it`() {
    assertNull(LiveCopyClock.readyAdvance(29_999 * 16L, 0))
    assertEquals(30_000L, LiveCopyClock.readyAdvance(30_000 * 16L, 0))
    assertNull(LiveCopyClock.readyAdvance(40_000 * 16L, 30_000))
    assertNull(LiveCopyClock.readyAdvance(10_000 * 16L, 30_000))
  }

  @Test
  fun `501 ms off is drifted and 500 ms is not`() {
    assertTrue(LiveCopyClock.drifted(true, 60_501, 60_000))
    assertTrue(LiveCopyClock.drifted(true, 59_499, 60_000))
    assertFalse(LiveCopyClock.drifted(true, 60_500, 60_000))
    assertFalse(LiveCopyClock.drifted(true, 59_500, 60_000))
  }

  @Test
  fun `a copy that did not close in time, or an m4a that can't be measured, counts as drifted`() {
    assertTrue(LiveCopyClock.drifted(false, 60_000, 60_000))
    assertTrue(LiveCopyClock.drifted(true, 60_000, null))
  }

  @Test
  fun `the silence check comes after 1 s, then every 30 s, and again after a new start of the microphone`() {
    assertFalse(LiveCopyClock.silenceCheckDue(1_999, 1_000, null))
    assertTrue(LiveCopyClock.silenceCheckDue(2_000, 1_000, null))
    assertFalse(LiveCopyClock.silenceCheckDue(31_999, 1_000, 2_000))
    assertTrue(LiveCopyClock.silenceCheckDue(32_000, 1_000, 2_000))
    assertFalse(LiveCopyClock.silenceCheckDue(50_500, 50_000, 32_000))
    assertTrue(LiveCopyClock.silenceCheckDue(51_000, 50_000, 32_000))
  }

  @Test
  fun `only a clear difference between the two captures is silence`() {
    assertTrue(LiveCopyClock.silencedDiffer(true, false))
    assertTrue(LiveCopyClock.silencedDiffer(false, true))
    assertFalse(LiveCopyClock.silencedDiffer(true, true))
    assertFalse(LiveCopyClock.silencedDiffer(false, false))
    assertFalse(LiveCopyClock.silencedDiffer(null, true))
    assertFalse(LiveCopyClock.silencedDiffer(false, null))
  }

  @Test
  fun `a slow microphone clock with a pause adds no zeros for the clock difference`() {
    // 3 hours of wall clock; the microphone gave 0.01% fewer samples, so the copy is 1080 ms short of the phone's clock.
    val first = LiveCopyClock.begin(0)
    val lastPositionMs = LiveCopyClock.recordedAt(first, 10_800_000)
    val resumed = LiveCopyClock.resume(LiveCopyClock.pause(first, 10_800_000), 10_801_000)
    assertEquals(50 * 16L, LiveCopyClock.gapSamples(resumed, 10_801_050, lastPositionMs))
  }

  @Test
  fun `a fast microphone clock with a pause drops nothing for the clock difference`() {
    val first = LiveCopyClock.begin(0)
    val lastPositionMs = LiveCopyClock.recordedAt(first, 10_800_000)
    val resumed = LiveCopyClock.resume(LiveCopyClock.pause(first, 10_800_000), 10_801_000)
    assertEquals(0L, LiveCopyClock.gapSamples(resumed, 10_801_000, lastPositionMs))
  }

  @Test
  fun `a pause inside the microphone's start leaves a negative gap that takes the zeros back`() {
    val first = LiveCopyClock.begin(0)
    // The microphone started at 600 ms, after the pause at 150 ms: 600 ms of zeros were written for the start.
    val resumed = LiveCopyClock.resume(LiveCopyClock.pause(first, 150), 1_000)
    assertEquals(-450 * 16L, LiveCopyClock.gapSamples(resumed, 1_000, 600))
  }

  @Test
  fun `the 30 s check always repeats, also when a change callback is registered`() {
    assertTrue(LiveCopyClock.silenceCheckDue(32_000, 1_000, 2_000))
    assertFalse(LiveCopyClock.silenceCheckDue(31_999, 1_000, 2_000))
  }

  @Test
  fun `free space limits are 500 MB to start and 200 MB while recording`() {
    val mb = 1024L * 1024
    assertTrue(LiveCopyClock.enoughToStart(500 * mb))
    assertFalse(LiveCopyClock.enoughToStart(500 * mb - 1))
    assertTrue(LiveCopyClock.enoughWhileRecording(200 * mb))
    assertFalse(LiveCopyClock.enoughWhileRecording(200 * mb - 1))
  }
}
