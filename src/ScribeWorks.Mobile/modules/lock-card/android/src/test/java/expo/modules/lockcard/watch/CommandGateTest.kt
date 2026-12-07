package expo.modules.lockcard.watch

import expo.modules.lockcard.RecorderService
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Test

class CommandGateTest {
  private val now = 1_765_027_800_000L

  private fun command(id: String, name: String = "bookmark", sentAtMs: Long = now) =
    WatchCommand(id, name, "rec", sentAtMs)

  @Test
  fun `each command maps to its recorder action`() {
    val gate = CommandGate()
    assertEquals(RecorderService.ACTION_PAUSE, gate.actionFor(command("1", "pause"), now))
    assertEquals(RecorderService.ACTION_RESUME, gate.actionFor(command("2", "resume"), now))
    assertEquals(RecorderService.ACTION_BOOKMARK, gate.actionFor(command("3", "bookmark"), now))
    assertEquals(RecorderService.ACTION_STOP, gate.actionFor(command("4", "stop"), now))
  }

  // Fails with the duplicate check removed: the second call would return ACTION_BOOKMARK, not null.
  @Test
  fun `the same id twice acts once`() {
    val gate = CommandGate()
    assertEquals(RecorderService.ACTION_BOOKMARK, gate.actionFor(command("a"), now))
    assertNull(gate.actionFor(command("a"), now))
  }

  // Fails if the set never evicts (the last call stays null) or evicts too early (the 64th-id check below).
  @Test
  fun `capacity is 64 ids`() {
    val gate = CommandGate()
    for (i in 1..65) assertNotEquals("id $i", null, gate.actionFor(command("id$i"), now))
    // id2 is still remembered right after the 65th id, so capacity 63 would fail here.
    assertNull(gate.actionFor(command("id2"), now))
    // id1 was evicted by the 65th, so it acts again.
    assertEquals(RecorderService.ACTION_BOOKMARK, gate.actionFor(command("id1"), now))
    // id1 evicted id2 just now; id4 is still remembered and stays a duplicate.
    assertNull(gate.actionFor(command("id4"), now))
  }

  // Fails with the staleness check removed: 5001 either way would map instead of returning null.
  @Test
  fun `a command more than 5000 ms from the phone clock is dropped`() {
    val gate = CommandGate()
    assertNull(gate.actionFor(command("past", sentAtMs = now - 5_001), now))
    assertNull(gate.actionFor(command("future", sentAtMs = now + 5_001), now))
  }

  @Test
  fun `a command within 5000 ms either way acts`() {
    val gate = CommandGate()
    assertEquals(RecorderService.ACTION_BOOKMARK, gate.actionFor(command("past", sentAtMs = now - 4_999), now))
    assertEquals(RecorderService.ACTION_BOOKMARK, gate.actionFor(command("future", sentAtMs = now + 4_999), now))
  }

  @Test
  fun `a dropped stale command does not use up its id`() {
    val gate = CommandGate()
    assertNull(gate.actionFor(command("x", sentAtMs = now - 9_000), now))
    assertEquals(RecorderService.ACTION_BOOKMARK, gate.actionFor(command("x"), now))
  }

  @Test
  fun `an unknown command maps to null`() {
    val gate = CommandGate()
    assertNull(gate.actionFor(command("1", "start"), now))
    assertNull(gate.actionFor(command("2", "discard"), now))
    assertNull(gate.actionFor(command("3", ""), now))
  }

  @Test
  fun `nothing maps to the start action`() {
    val gate = CommandGate()
    val names = listOf("pause", "resume", "bookmark", "stop", "start", "ACTION_START", RecorderService.ACTION_START)
    for ((i, name) in names.withIndex()) {
      assertNotEquals(name, RecorderService.ACTION_START, gate.actionFor(command("n$i", name), now))
    }
  }

  // Fails with abs(now - sentAtMs): the subtraction overflows for Long.MIN_VALUE and the command gets through.
  @Test
  fun `extreme sentAtMs values are dropped`() {
    val gate = CommandGate()
    assertNull(gate.actionFor(command("min", sentAtMs = Long.MIN_VALUE), now))
    assertNull(gate.actionFor(command("max", sentAtMs = Long.MAX_VALUE), now))
    // now - (now + MIN_VALUE) is Long.MIN_VALUE under the old subtraction; abs() leaves it negative, so it would have acted.
    assertNull(gate.actionFor(command("wrap", sentAtMs = now + Long.MIN_VALUE), now))
  }
}
