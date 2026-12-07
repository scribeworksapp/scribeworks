package expo.modules.lockcard

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ElapsedClockTest {
  @Test
  fun `pauses are excluded from the elapsed time`() {
    val clock = ElapsedClock()
    clock.start(1_000)
    clock.pause(11_000)
    assertEquals(10_000L, clock.elapsed(15_000))
    clock.resume(16_000)
    assertEquals(20_000L, clock.elapsed(26_000))
  }

  @Test
  fun `a bookmark inside a pause keeps the paused offset`() {
    val clock = ElapsedClock()
    clock.start(0)
    clock.pause(10_000)
    assertTrue(clock.bookmark(14_000))
    assertEquals(listOf(10_000L), clock.bookmarks)
  }

  @Test
  fun `the 1001st bookmark is ignored`() {
    val clock = ElapsedClock()
    clock.start(0)
    repeat(MAX_BOOKMARKS) { assertTrue(clock.bookmark(it.toLong())) }
    assertFalse(clock.bookmark(5_000))
    assertEquals(MAX_BOOKMARKS, clock.bookmarks.size)
  }

  @Test
  fun `bookmarks are ascending`() {
    val clock = ElapsedClock()
    clock.start(0)
    clock.bookmark(1_000)
    clock.bookmark(3_000)
    assertEquals(listOf(1_000L, 3_000L), clock.bookmarks)
  }
}
