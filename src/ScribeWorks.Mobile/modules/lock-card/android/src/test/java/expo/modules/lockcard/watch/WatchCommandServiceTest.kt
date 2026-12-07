package expo.modules.lockcard.watch

import expo.modules.lockcard.RecorderService
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class WatchCommandServiceTest {
  private val now = 1_765_027_800_000L
  private val started = mutableListOf<Pair<String, String>>()
  private var recording = true

  private fun handler() = WatchCommandHandler({ recording }, CommandGate(), { now }, { a, id -> started += a to id })

  private fun bytes(id: String, name: String = "stop", sentAtMs: Long = now) =
    WatchProtocol.encodeCommand(WatchCommand(id, name, "rec-1", sentAtMs))

  @Test
  fun `a gated stop while recording starts ACTION_STOP with the recording id`() {
    handler().handle(WatchProtocol.COMMAND_PATH, bytes("a"))
    assertEquals(listOf(RecorderService.ACTION_STOP to "rec-1"), started)
  }

  // Fails with the isRecording check removed: the stop would start the service while idle.
  @Test
  fun `nothing starts while not recording`() {
    recording = false
    handler().handle(WatchProtocol.COMMAND_PATH, bytes("a"))
    assertTrue(started.isEmpty())
  }

  // Fails with the staleness check removed: the old command would start ACTION_STOP.
  @Test
  fun `a stale command starts nothing`() {
    handler().handle(WatchProtocol.COMMAND_PATH, bytes("a", sentAtMs = now - 60_000))
    assertTrue(started.isEmpty())
  }

  // Fails with the duplicate check removed: the second delivery would start a second ACTION_STOP.
  @Test
  fun `a duplicate command starts once`() {
    val h = handler()
    h.handle(WatchProtocol.COMMAND_PATH, bytes("a"))
    h.handle(WatchProtocol.COMMAND_PATH, bytes("a"))
    assertEquals(1, started.size)
  }

  @Test
  fun `an unknown command starts nothing`() {
    handler().handle(WatchProtocol.COMMAND_PATH, bytes("a", name = "start"))
    assertTrue(started.isEmpty())
  }

  // Fails with the path check removed: the valid body on another path would start ACTION_STOP.
  @Test
  fun `a wrong path starts nothing`() {
    handler().handle("/scribeworks/recorder/other", bytes("a"))
    assertTrue(started.isEmpty())
  }

  @Test
  fun `bad bytes start nothing`() {
    handler().handle(WatchProtocol.COMMAND_PATH, "not json".toByteArray())
    assertTrue(started.isEmpty())
  }
}
