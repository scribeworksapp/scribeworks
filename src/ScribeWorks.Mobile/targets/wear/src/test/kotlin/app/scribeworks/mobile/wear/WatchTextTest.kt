package app.scribeworks.mobile.wear

import org.junit.Assert.assertEquals
import org.junit.Test

class WatchTextTest {
  private fun state(phase: String) = WatchState(phase, "r1", 0, 1, 0)

  @Test
  fun time_under_an_hour_is_minutes_and_seconds() {
    assertEquals("0:42", WatchText.time(42_000))
    assertEquals("12:34", WatchText.time(754_000))
  }

  @Test
  fun time_over_an_hour_has_hours() {
    assertEquals("1:02:03", WatchText.time(3_723_000))
  }

  @Test
  fun time_is_never_negative() {
    assertEquals("0:00", WatchText.time(-5_000))
  }

  @Test
  fun titles_for_the_three_phases() {
    assertEquals("Recording", WatchText.title(state("recording")))
    assertEquals("Paused", WatchText.title(state("paused")))
    assertEquals("Not recording", WatchText.title(state("idle")))
  }

  @Test
  fun bookmarks_are_empty_singular_and_plural() {
    assertEquals("", WatchText.bookmarks(0))
    assertEquals("1 bookmark", WatchText.bookmarks(1))
    assertEquals("2 bookmarks", WatchText.bookmarks(2))
  }
}
