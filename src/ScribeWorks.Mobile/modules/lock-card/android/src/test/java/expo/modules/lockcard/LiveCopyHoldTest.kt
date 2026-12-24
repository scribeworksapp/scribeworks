package expo.modules.lockcard

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.io.IOException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.atomic.AtomicInteger

class LiveCopyHoldTest {
  @get:Rule val tmp = TemporaryFolder()

  private val root: File get() = tmp.root
  private val pending: File get() = File(root, "lock-card/pending-stops.json")
  private val meta = LiveCopyMeta(1_700_000_000_000, 0, StartedFrom.APP)
  private val inline = StopSettle { it.run() }

  private fun stop(id: String) =
    PendingStop(id, "file://${LiveCopyFiles.recordingM4a(root, id).absolutePath}", 5_000, 1, 0, emptyList(), StartedFrom.APP)

  private fun copyOnDisk(id: String) {
    LiveCopyFiles.liveDir(root).mkdirs()
    LiveCopyFiles.wav(root, id).writeBytes(LiveCopyFiles.header(0) + ByteArray(32_000))
    LiveCopyFiles.meta(root, id).writeText(meta.encode())
  }

  @Test
  fun `the copy is told to stop before the recorder is finished, and the stop is held back from the first step`() {
    val hold = CopyHold()
    val steps = ArrayList<String>()

    val written = StopFlow.stopLocked(
      hold,
      "a",
      stopCopy = { steps.add("copy:" + hold.held()) },
      finishRecorder = { steps.add("recorder") },
      writeStop = { steps.add("write:" + hold.held()); stop("a") },
    )

    assertEquals(listOf("copy:[a]", "recorder", "write:[a]"), steps)
    assertEquals("a", written.id)
    assertTrue(hold.visible(listOf(written)).isEmpty())
  }

  @Test
  fun `a write that throws lifts the hold and rethrows, so the next stop is not hidden`() {
    val hold = CopyHold()
    try {
      StopFlow.stopLocked<PendingStop>(hold, "a", {}, {}, { throw IOException("disk full") })
      fail("expected the write error")
    } catch (e: IOException) {
      assertEquals("disk full", e.message)
    }
    assertTrue(hold.held().isEmpty())

    StopFlow.stopLocked(hold, "b", {}, {}, { stop("b") })
    inline.settle(hold, "b", 500, check = { false }, onDrifted = {})
    assertEquals(listOf("b"), hold.visible(listOf(stop("b"))).map { it.id })
  }

  @Test
  fun `a copy that fails to stop does not stop the recorder from finishing`() {
    val hold = CopyHold()
    var finished = false
    StopFlow.stopLocked(hold, "a", { throw IllegalStateException("copy") }, { finished = true }, { stop("a") })
    assertTrue(finished)
  }

  @Test
  fun `a stop with no copy holds nothing`() {
    val hold = CopyHold()
    StopFlow.stopLocked(hold, null, {}, {}, { assertTrue(hold.held().isEmpty()); stop("a") })
    assertTrue(hold.held().isEmpty())
  }

  @Test
  fun `settling lifts the hold and tells drifted once when the check says so`() {
    val hold = CopyHold().also { it.hold("a") }
    val told = AtomicInteger()

    inline.settle(hold, "a", 500, check = { true }, onDrifted = { told.incrementAndGet() })

    assertEquals(1, told.get())
    assertTrue(hold.held().isEmpty())
  }

  @Test
  fun `settling tells nothing when the copy is fine`() {
    val hold = CopyHold().also { it.hold("a") }
    val told = AtomicInteger()
    inline.settle(hold, "a", 500, check = { false }, onDrifted = { told.incrementAndGet() })
    assertEquals(0, told.get())
    assertTrue(hold.held().isEmpty())
  }

  @Test
  fun `a check that throws counts as drifted`() {
    val hold = CopyHold().also { it.hold("a") }
    val told = AtomicInteger()
    inline.settle(hold, "a", 500, check = { throw IllegalStateException("m4a") }, onDrifted = { told.incrementAndGet() })
    assertEquals(1, told.get())
  }

  @Test
  fun `a check that is not done within the budget ends the copy as drifted once, and a late result changes nothing`() {
    val hold = CopyHold().also { it.hold("a") }
    val told = AtomicInteger()
    val release = CountDownLatch(1)
    val finished = CountDownLatch(1)

    StopSettle().settle(hold, "a", 50, check = { release.await(); finished.countDown(); false }, onDrifted = { told.incrementAndGet() })

    assertEquals(1, told.get())
    assertTrue(hold.held().isEmpty())
    release.countDown()
    assertTrue(finished.await(2, java.util.concurrent.TimeUnit.SECONDS))
    assertEquals(1, told.get())
  }

  @Test
  fun `the check runs off the calling thread`() {
    val hold = CopyHold().also { it.hold("a") }
    var checkThread: Thread? = null
    StopSettle().settle(hold, "a", 2_000, check = { checkThread = Thread.currentThread(); false }, onDrifted = {})
    assertTrue(checkThread !== Thread.currentThread())
  }

  @Test
  fun `a new recording during the wait keeps the service and the card`() {
    var ended = 0
    StopFlow.endIfIdle({ true }) { ended++ }
    assertEquals(0, ended)
    StopFlow.endIfIdle({ false }) { ended++ }
    assertEquals(1, ended)
  }

  @Test
  fun `a recover during the wait does nothing and works once the wait is over`() {
    copyOnDisk("a")
    val hold = CopyHold()
    StopFlow.stopLocked(hold, "a", {}, {}, { stop("a") })

    assertFalse(LiveCopyFiles.recover(root, "a", pending, hold.held()))
    assertTrue(LiveCopyFiles.list(root, hold.held()).isEmpty())
    assertTrue(LiveCopyFiles.wav(root, "a").exists())

    inline.settle(hold, "a", 500, check = { false }, onDrifted = {})
    assertEquals(listOf("a"), LiveCopyFiles.list(root, hold.held()).map { it.id })
  }

  @Test
  fun `a kill before the stop is written leaves the copy to be recovered into a recording`() {
    copyOnDisk("a")
    try {
      StopFlow.stopLocked<PendingStop>(CopyHold(), "a", {}, {}, { throw IOException("killed") })
    } catch (_: IOException) {
    }

    // The next start: a new hold, nothing on disk but the copy.
    val afterKill = CopyHold()
    assertTrue(LiveCopyFiles.recover(root, "a", pending, afterKill.held()))
    assertEquals(listOf("a"), PendingStops.list(pending).map { it.id })
    assertTrue(LiveCopyFiles.recordingWav(root, "a").exists())
  }

  @Test
  fun `a kill after the stop was written and before the copy was settled shows the stop and offers no recovery`() {
    copyOnDisk("a")
    StopFlow.stopLocked(CopyHold(), "a", {}, {}, { stop("a").also { PendingStops.append(pending, it) } })

    // The next start: the hold is gone with the process.
    val afterKill = CopyHold()
    assertEquals(listOf("a"), afterKill.visible(PendingStops.list(pending)).map { it.id })
    assertFalse(LiveCopyFiles.recover(root, "a", pending, afterKill.held()))
    assertEquals(1, PendingStops.list(pending).size)
    assertEquals(listOf("a"), LiveCopyFiles.list(root, afterKill.held()).map { it.id })
  }
}
