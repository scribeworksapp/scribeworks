package expo.modules.lockcard

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder

class LiveCopyFilesTest {
  @get:Rule val tmp = TemporaryFolder()

  private val root: File get() = tmp.root
  private val pending: File get() = File(root, "lock-card/pending-stops.json")
  private val meta = LiveCopyMeta(1_700_000_000_000, -300, StartedFrom.LOCK_SCREEN)

  /** A copy as a kill leaves it: the header written at the start says no data, the samples are all there. */
  private fun killedCopy(id: String, dataBytes: Int, extra: Int = 0) {
    LiveCopyFiles.liveDir(root).mkdirs()
    LiveCopyFiles.wav(root, id).writeBytes(LiveCopyFiles.header(0) + ByteArray(dataBytes + extra) { 3 })
    LiveCopyFiles.meta(root, id).writeText(meta.encode())
  }

  private fun dataSize(file: File): Int = ByteBuffer.wrap(file.readBytes(), 40, 4).order(ByteOrder.LITTLE_ENDIAN).getInt()

  private fun riffSize(file: File): Int = ByteBuffer.wrap(file.readBytes(), 4, 4).order(ByteOrder.LITTLE_ENDIAN).getInt()

  private fun m4aStop(id: String) =
    PendingStop(id, "file://${LiveCopyFiles.recordingM4a(root, id).absolutePath}", 5_000, 1, 0, emptyList(), StartedFrom.APP)

  @Test
  fun `a header left unfinished by a kill is repaired and gives the right length`() {
    killedCopy("a", dataBytes = 32_000 * 3, extra = 1)
    val wav = LiveCopyFiles.wav(root, "a")
    assertEquals(0, dataSize(wav))

    val bytes = LiveCopyFiles.repairHeader(wav)

    assertEquals(96_000L, bytes)
    assertEquals(96_000, dataSize(wav))
    assertEquals(36 + 96_000, riffSize(wav))
    assertEquals(44L + 96_000, wav.length())
    assertEquals(3_000L, LiveCopyFiles.lengthMs(wav))
  }

  @Test
  fun `the header is a 16 kHz mono 16-bit PCM header`() {
    val h = ByteBuffer.wrap(LiveCopyFiles.header(64_000)).order(ByteOrder.LITTLE_ENDIAN)
    assertEquals(44, h.capacity())
    assertEquals(1, h.getShort(20).toInt())
    assertEquals(1, h.getShort(22).toInt())
    assertEquals(16_000, h.getInt(24))
    assertEquals(32_000, h.getInt(28))
    assertEquals(16, h.getShort(34).toInt())
    assertArrayEquals("data".toByteArray(), LiveCopyFiles.header(0).copyOfRange(36, 40))
  }

  @Test
  fun `list leaves out the copy being written`() {
    killedCopy("done", 32_000)
    killedCopy("writing", 64_000)

    assertEquals(listOf("done"), LiveCopyFiles.list(root, setOf("writing")).map { it.id })
    assertEquals(listOf("done", "writing"), LiveCopyFiles.list(root, emptySet()).map { it.id })
    assertEquals(1_000L, LiveCopyFiles.list(root, setOf("writing")).single().durationMs)
  }

  @Test
  fun `list is empty when there is no live folder`() {
    assertTrue(LiveCopyFiles.list(root, emptySet()).isEmpty())
  }

  @Test
  fun `remove deletes the copy and its json and ignores an unknown id`() {
    killedCopy("a", 32_000)
    LiveCopyFiles.remove(root, "nope")
    assertTrue(LiveCopyFiles.wav(root, "a").exists())
    LiveCopyFiles.remove(root, "a")
    assertFalse(LiveCopyFiles.wav(root, "a").exists())
    assertFalse(LiveCopyFiles.meta(root, "a").exists())
  }

  @Test
  fun `recover appends the pending stop, moves the file and deletes the broken m4a`() {
    killedCopy("a", dataBytes = 32_000 * 10)
    LiveCopyFiles.recordingM4a(root, "a").also { it.parentFile!!.mkdirs() }.writeBytes(ByteArray(10))

    assertTrue(LiveCopyFiles.recover(root, "a", pending, emptySet()))

    val stop = PendingStops.list(pending).single()
    val target = LiveCopyFiles.recordingWav(root, "a")
    assertEquals("a", stop.id)
    assertEquals("file://${target.absolutePath}", stop.fileUri)
    assertEquals(10_000L, stop.durationMs)
    assertEquals(1_700_000_000_000L, stop.startedAtMs)
    assertEquals(-300, stop.utcOffsetMinutes)
    assertEquals(StartedFrom.LOCK_SCREEN, stop.startedFrom)
    assertTrue(stop.bookmarksMs.isEmpty())
    assertTrue(target.exists())
    assertEquals(320_000, dataSize(target))
    assertFalse(LiveCopyFiles.wav(root, "a").exists())
    assertFalse(LiveCopyFiles.recordingM4a(root, "a").exists())
    assertFalse(LiveCopyFiles.meta(root, "a").exists())
  }

  @Test
  fun `recover does nothing when a pending stop exists for that id`() {
    killedCopy("a", 32_000)
    LiveCopyFiles.recordingM4a(root, "a").also { it.parentFile!!.mkdirs() }.writeBytes(ByteArray(10))
    PendingStops.append(pending, m4aStop("a"))
    val before = pending.readText()

    assertFalse(LiveCopyFiles.recover(root, "a", pending, emptySet()))

    assertEquals(before, pending.readText())
    assertTrue(LiveCopyFiles.wav(root, "a").exists())
    assertTrue(LiveCopyFiles.recordingM4a(root, "a").exists())
    assertFalse(LiveCopyFiles.recordingWav(root, "a").exists())
  }

  @Test
  fun `recover does nothing for an unknown id or a copy without its json`() {
    assertFalse(LiveCopyFiles.recover(root, "nope", pending, emptySet()))
    killedCopy("a", 32_000)
    LiveCopyFiles.meta(root, "a").delete()
    assertFalse(LiveCopyFiles.recover(root, "a", pending, emptySet()))
    assertTrue(LiveCopyFiles.wav(root, "a").exists())
    assertFalse(pending.exists())
  }

  @Test
  fun `recover does nothing for the copy being written`() {
    killedCopy("a", 32_000)
    assertFalse(LiveCopyFiles.recover(root, "a", pending, setOf("a")))
    assertTrue(LiveCopyFiles.wav(root, "a").exists())
    assertFalse(pending.exists())
  }

  @Test
  fun `a crash after the append and before the move is finished by recovering again`() {
    killedCopy("a", dataBytes = 32_000 * 4)
    LiveCopyFiles.recordingM4a(root, "a").also { it.parentFile!!.mkdirs() }.writeBytes(ByteArray(10))
    // What the first recover left when it was killed between its two steps.
    PendingStops.append(
      pending,
      PendingStop("a", "file://${LiveCopyFiles.recordingWav(root, "a").absolutePath}", 4_000, 1_700_000_000_000, -300, emptyList(), StartedFrom.LOCK_SCREEN),
    )

    assertTrue(LiveCopyFiles.recover(root, "a", pending, emptySet()))

    assertEquals(1, PendingStops.list(pending).size)
    assertTrue(LiveCopyFiles.recordingWav(root, "a").exists())
    assertEquals(128_000, dataSize(LiveCopyFiles.recordingWav(root, "a")))
    assertFalse(LiveCopyFiles.wav(root, "a").exists())
    assertFalse(LiveCopyFiles.recordingM4a(root, "a").exists())
  }

  @Test
  fun `recovering a finished recovery again changes nothing`() {
    killedCopy("a", 32_000)
    assertTrue(LiveCopyFiles.recover(root, "a", pending, emptySet()))
    val before = pending.readText()

    assertFalse(LiveCopyFiles.recover(root, "a", pending, emptySet()))

    assertEquals(before, pending.readText())
    assertTrue(LiveCopyFiles.recordingWav(root, "a").exists())
  }

  @Test
  fun `a json that is empty or broken makes recover do nothing and not throw`() {
    killedCopy("a", 32_000)
    LiveCopyFiles.meta(root, "a").writeText("")
    assertFalse(LiveCopyFiles.recover(root, "a", pending, emptySet()))
    LiveCopyFiles.meta(root, "a").writeText("{not json")
    assertFalse(LiveCopyFiles.recover(root, "a", pending, emptySet()))
    assertTrue(LiveCopyFiles.wav(root, "a").exists())
    assertFalse(pending.exists())
  }

  @Test
  fun `a kill between the move and the deletes is cleaned up by the sweep`() {
    killedCopy("a", 32_000)
    LiveCopyFiles.recordingM4a(root, "a").also { it.parentFile!!.mkdirs() }.writeBytes(ByteArray(10))
    assertTrue(LiveCopyFiles.recover(root, "a", pending, emptySet()))
    // What the kill left: the move done, the m4a and the json still there.
    LiveCopyFiles.recordingM4a(root, "a").writeBytes(ByteArray(10))
    LiveCopyFiles.meta(root, "a").writeText(meta.encode())

    LiveCopyFiles.sweep(root, pending) { emptySet() }

    assertFalse(LiveCopyFiles.recordingM4a(root, "a").exists())
    assertFalse(LiveCopyFiles.meta(root, "a").exists())
    assertTrue(LiveCopyFiles.recordingWav(root, "a").exists())
    assertEquals(1, PendingStops.list(pending).size)
  }

  @Test
  fun `the sweep keeps the m4a of a normal recording and a json whose copy is there or being written`() {
    killedCopy("copy", 32_000)
    killedCopy("writing", 32_000)
    LiveCopyFiles.wav(root, "writing").delete()
    LiveCopyFiles.meta(root, "orphan").writeText(meta.encode())
    LiveCopyFiles.recordingM4a(root, "orphan").also { it.parentFile!!.mkdirs() }.writeBytes(ByteArray(10))

    LiveCopyFiles.sweep(root, pending) { setOf("writing") }

    assertTrue(LiveCopyFiles.meta(root, "copy").exists())
    assertTrue(LiveCopyFiles.meta(root, "writing").exists())
    assertFalse(LiveCopyFiles.meta(root, "orphan").exists())
    // No moved .wav beside the orphan: its m4a is a real recording and stays.
    assertTrue(LiveCopyFiles.recordingM4a(root, "orphan").exists())
  }

  @Test
  fun `the sweep cleans a kill's leftovers also after the stop was already saved and acked`() {
    killedCopy("a", 32_000)
    LiveCopyFiles.recordingM4a(root, "a").also { it.parentFile!!.mkdirs() }.writeBytes(ByteArray(10))
    assertTrue(LiveCopyFiles.recover(root, "a", pending, emptySet()))
    PendingStops.ack(pending, "a")
    LiveCopyFiles.recordingM4a(root, "a").writeBytes(ByteArray(10))
    LiveCopyFiles.meta(root, "a").writeText(meta.encode())

    LiveCopyFiles.sweep(root, pending) { emptySet() }

    assertFalse(LiveCopyFiles.recordingM4a(root, "a").exists())
    assertFalse(LiveCopyFiles.meta(root, "a").exists())
  }

  @Test
  fun `the meta round trips`() {
    assertEquals(meta, LiveCopyMeta.decode(meta.encode()))
  }
}
