package expo.modules.lockcard

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class RecorderStateTest {
  @get:Rule val folder = TemporaryFolder()

  private fun pendingFile(): File = File(folder.root, "lock-card/pending-stops.json")

  @Test
  fun `start while recording is refused`() {
    val state = RecorderState()
    state.start("a", 0, 1_000, 420)
    assertThrows(IllegalStateException::class.java) { state.start("b", 5, 1_005, 420) }
    assertEquals("a", state.id)
  }

  @Test
  fun `discard leaves no pending stop`() {
    val file = pendingFile()
    val state = RecorderState()
    state.start("a", 0, 1_000, 420)
    state.discard()
    assertFalse(state.active)
    // Nothing is left to stop, so nothing can reach the pending-stops file.
    assertThrows(IllegalStateException::class.java) { state.stop(5, "file:///a") { PendingStops.append(file, it) } }
    assertTrue(PendingStops.list(file).isEmpty())
  }

  @Test
  fun `stop appends exactly one pending stop with the elapsed time and bookmarks`() {
    val file = pendingFile()
    val state = RecorderState()
    state.start("a", 1_000, 1_765_000_000_000, 420)
    state.bookmark(4_000)
    state.pause(6_000)
    state.resume(9_000)
    state.bookmark(10_000)
    val stop = state.stop(11_000, "file:///x/a.m4a") { PendingStops.append(file, it) }
    val saved = PendingStops.list(file)
    assertEquals(listOf(stop), saved)
    assertEquals(7_000L, stop.durationMs)
    assertEquals(listOf(3_000L, 6_000L), stop.bookmarksMs)
    assertEquals(420, stop.utcOffsetMinutes)
    assertEquals(1_765_000_000_000, stop.startedAtMs)
    assertFalse(state.active)
  }

  @Test
  fun `a new recording can start after a stop`() {
    val state = RecorderState()
    state.start("a", 0, 0, 0)
    state.stop(1_000, "file:///a") { }
    state.start("b", 2_000, 0, 0)
    assertEquals("b", state.id)
  }

  @Test
  fun `an action for the running recording id applies`() {
    val state = RecorderState()
    state.start("a", 0, 0, 0)
    assertTrue(state.matches("a"))
  }

  // Fails with the id check removed from matches(): "other" would match.
  @Test
  fun `an action for a different recording id does nothing`() {
    val state = RecorderState()
    state.start("a", 0, 0, 0)
    assertFalse(state.matches("other"))
  }

  // Fails with the id check removed: the old id would match the new recording.
  @Test
  fun `after a stop and a new start an action carrying the old id does nothing`() {
    val state = RecorderState()
    state.start("a", 0, 0, 0)
    state.stop(1_000, "file:///a") { }
    state.start("b", 2_000, 0, 0)
    assertFalse(state.matches("a"))
    assertTrue(state.matches("b"))
  }

  @Test
  fun `an action with no expected id behaves as before`() {
    val state = RecorderState()
    assertTrue(state.matches(null))
    state.start("a", 0, 0, 0)
    assertTrue(state.matches(null))
  }

  @Test
  fun `nothing matches a recording id when idle`() {
    assertFalse(RecorderState().matches("a"))
  }

  @Test
  fun `stop carries where the recording started`() {
    val state = RecorderState()
    state.start("a", 0, 0, 0, from = StartedFrom.LOCK_SCREEN)
    assertEquals(StartedFrom.LOCK_SCREEN, state.stop(1_000, "file:///a") { }.startedFrom)
  }

  @Test
  fun `a recording started without a source began in the app`() {
    val state = RecorderState()
    state.start("a", 0, 0, 0)
    assertEquals(StartedFrom.APP, state.stop(1_000, "file:///a") { }.startedFrom)
    state.start("b", 0, 0, 0, from = StartedFrom.LOCK_SCREEN)
    state.stop(1_000, "file:///b") { }
    state.start("c", 0, 0, 0)
    assertEquals(StartedFrom.APP, state.stop(1_000, "file:///c") { }.startedFrom)
  }
}
