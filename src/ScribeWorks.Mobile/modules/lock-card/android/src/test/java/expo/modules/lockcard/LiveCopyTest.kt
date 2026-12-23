package expo.modules.lockcard

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder

private class FakeMic(
  private val reads: Int,
  var silent: Boolean? = false,
  private val startsOk: Boolean = true,
  private val onRead: (Int) -> Unit = {},
  private val onStop: (Int) -> Unit = {},
  private val onStart: () -> Unit = {},
  private val atLimit: () -> Unit = {},
  private val advanceMs: () -> Unit = {},
  private val watch: Boolean = false,
  private val emptyFirst: Int = 0,
) : MicInput {
  private var empties = 0
  private var changed: (() -> Unit)? = null

  override fun watchSilence(changed: () -> Unit): Boolean {
    this.changed = changed
    return watch
  }

  fun fireChange() {
    changed?.invoke()
  }

  var starts = 0
  var stops = 0
  var released = false
  private var served = 0

  override fun start(): Boolean {
    onStart()
    starts++
    return startsOk
  }

  override fun read(into: ShortArray): Int {
    if (empties < emptyFirst) {
      empties++
      return 0
    }
    if (served >= reads) {
      atLimit()
      return 0
    }
    served++
    advanceMs()
    onRead(served)
    into.fill(7)
    return into.size
  }

  override fun stop() {
    onStop(stops++)
  }

  override fun release() {
    released = true
  }

  override fun silenced(): Boolean? = silent
}

class LiveCopyTest {
  @get:Rule val tmp = TemporaryFolder()

  private val meta = LiveCopyMeta(1_700_000_000_000, 0, StartedFrom.APP)
  private val ready = ArrayList<LiveAudioInfo>()
  private val ended = ArrayList<Pair<String, String>>()
  private var clock = 0L
  private var free = Long.MAX_VALUE

  private fun build(
    openMic: () -> MicInput?,
    mainSilenced: () -> Boolean? = { false },
    launch: (Runnable) -> Unit = { it.run() },
  ) = LiveCopy(
    id = "a",
    meta = meta,
    root = tmp.root,
    openMic = openMic,
    mainSilenced = mainSilenced,
    now = { clock },
    freeBytes = { free },
    onReady = { ready.add(it) },
    onEnded = { id, reason -> ended.add(id to reason) },
    launch = launch,
  )

  private fun samples(file: File): ShortArray {
    val b = ByteBuffer.wrap(file.readBytes(), LiveCopyFiles.HEADER_BYTES, file.length().toInt() - LiveCopyFiles.HEADER_BYTES)
    val s = b.order(ByteOrder.LITTLE_ENDIAN).asShortBuffer()
    return ShortArray(s.remaining()).also { s.get(it) }
  }

  private fun dataSize(file: File): Int = ByteBuffer.wrap(file.readBytes(), 40, 4).order(ByteOrder.LITTLE_ENDIAN).getInt()

  private fun assertNoFiles() {
    assertFalse(LiveCopyFiles.wav(tmp.root, "a").exists())
    assertFalse(LiveCopyFiles.meta(tmp.root, "a").exists())
  }

  @Test
  fun `a stop right after the start never opens the microphone`() {
    var task: Runnable? = null
    var opened = 0
    val copy = build(openMic = { opened++; null }, launch = { task = it })

    copy.start(1_000)
    copy.stop()
    task!!.run()

    assertEquals(0, opened)
    assertNoFiles()
    assertTrue(copy.awaitClosed(0))
    assertTrue(ended.isEmpty())
    assertNull(copy.ended)
    assertTrue(LiveCopy.writing().isEmpty())
  }

  @Test
  fun `a stop that comes while the microphone opens wins and the microphone is let go`() {
    lateinit var copy: LiveCopy
    val mic = FakeMic(reads = 10)
    copy = build(openMic = { copy.stop(); mic })

    copy.start(1_000)

    assertEquals(0, mic.starts)
    assertTrue(mic.released)
    assertNoFiles()
    assertTrue(ended.isEmpty())
  }

  @Test
  fun `a discard before the microphone opened leaves nothing and tells nobody`() {
    var task: Runnable? = null
    val copy = build(openMic = { error("never opened") }, launch = { task = it })

    copy.start(1_000)
    copy.discard()
    task!!.run()

    assertNoFiles()
    assertTrue(ended.isEmpty())
    assertTrue(copy.over)
  }

  @Test
  fun `the file starts with the zeros between the recorder running and the first sample, then the audio`() {
    lateinit var copy: LiveCopy
    // The recorder ran at 1800; the microphone gave its first sample at 1900.
    clock = 1_900
    val mic = FakeMic(reads = 310, atLimit = { copy.stop() })
    copy = build(openMic = { mic })

    copy.start(1_800)

    val wav = LiveCopyFiles.wav(tmp.root, "a")
    val s = samples(wav)
    assertEquals(1_600 + 310 * 1_600, s.size)
    assertTrue(s.take(1_600).all { it == 0.toShort() })
    assertEquals(7.toShort(), s[1_600])
    assertEquals(s.size * 2, dataSize(wav))
    assertEquals(31_100L, copy.lengthMs)
    assertEquals(listOf(30_000L), ready.map { it.readyMs })
    assertEquals("a", ready.single().id)
    assertEquals("file://${wav.absolutePath}", ready.single().uri)
    assertEquals(44, ready.single().dataOffset)
    assertTrue(ended.isEmpty())
    assertFalse(copy.over)
    assertTrue(LiveCopy.writing().isEmpty())
    assertTrue(LiveCopyFiles.meta(tmp.root, "a").exists())
  }

  @Test
  fun `a pause adds no samples and the gap after it is filled`() {
    lateinit var copy: LiveCopy
    clock = 1_800
    val mic = FakeMic(
      reads = 60,
      advanceMs = { clock += 100 },
      onRead = { if (it == 50) copy.pause(6_800) },
      onStop = {
        // The first stop is the pause: resumed at 11000, the microphone gives its first sample at 11300.
        if (it == 0) {
          clock = 11_300
          copy.resume(11_000)
        }
      },
      atLimit = { copy.stop() },
    )
    copy = build(openMic = { mic })

    copy.start(1_800)

    // 5000 ms recorded before the pause + 300 ms before the first sample after it + 10 reads of 100 ms.
    assertEquals(6_300L, copy.lengthMs)
    val s = samples(LiveCopyFiles.wav(tmp.root, "a"))
    assertEquals(6_300 * 16, s.size)
    assertEquals(2, mic.starts)
    // The gap sits right after the 50 reads before the pause.
    assertEquals(7.toShort(), s[50 * 1_600 - 1])
    assertTrue(s.slice(50 * 1_600 until 50 * 1_600 + 4_800).all { it == 0.toShort() })
    assertEquals(7.toShort(), s[50 * 1_600 + 4_800])
  }

  @Test
  fun `a capture the system silences ends the copy with silent, gives the microphone back and deletes the files`() {
    lateinit var copy: LiveCopy
    clock = 1_000
    val mic = FakeMic(reads = 100, silent = true, advanceMs = { clock += 100 }, atLimit = { copy.stop() })
    copy = build(openMic = { mic }, mainSilenced = { false })

    copy.start(1_000)

    assertEquals("silent", copy.ended)
    assertEquals(listOf("a" to "silent"), ended)
    assertTrue(mic.stops >= 1)
    assertTrue(mic.released)
    assertNoFiles()
    assertNull(copy.audio())
    assertTrue(copy.over)
  }

  @Test
  fun `two captures that agree keep the copy going, even when both are silenced`() {
    lateinit var copy: LiveCopy
    clock = 1_000
    val mic = FakeMic(reads = 40, silent = true, advanceMs = { clock += 100 }, atLimit = { copy.stop() })
    copy = build(openMic = { mic }, mainSilenced = { true })

    copy.start(1_000)

    assertNull(copy.ended)
    assertTrue(ended.isEmpty())
    assertTrue(LiveCopyFiles.wav(tmp.root, "a").exists())
  }

  @Test
  fun `a main recorder whose state throws is not a difference`() {
    lateinit var copy: LiveCopy
    clock = 1_000
    val mic = FakeMic(reads = 40, silent = true, advanceMs = { clock += 100 }, atLimit = { copy.stop() })
    copy = build(openMic = { mic }, mainSilenced = { throw IllegalStateException("released") })

    copy.start(1_000)

    assertNull(copy.ended)
    assertTrue(ended.isEmpty())
  }

  @Test
  fun `no microphone ends the copy with failed and leaves no files`() {
    val copy = build(openMic = { null })

    copy.start(1_000)

    assertEquals(listOf("a" to "failed"), ended)
    assertNoFiles()
    assertTrue(copy.awaitClosed(0))
  }

  @Test
  fun `a microphone that throws when it opens ends the copy with failed`() {
    val copy = build(openMic = { throw SecurityException("no permission") })

    copy.start(1_000)

    assertEquals(listOf("a" to "failed"), ended)
    assertNoFiles()
  }

  @Test
  fun `a microphone that will not start ends the copy with failed`() {
    val mic = FakeMic(reads = 10, startsOk = false)
    val copy = build(openMic = { mic })

    copy.start(1_000)

    assertEquals(listOf("a" to "failed"), ended)
    assertTrue(mic.released)
    assertNoFiles()
  }

  @Test
  fun `a read error ends the copy with failed`() {
    val copy = build(openMic = {
      object : MicInput {
        override fun start() = true
        override fun read(into: ShortArray) = -3
        override fun stop() {}
        override fun release() {}
        override fun silenced(): Boolean? = null
      }
    })

    copy.start(1_000)

    assertEquals(listOf("a" to "failed"), ended)
    assertNoFiles()
  }

  @Test
  fun `under 200 MB free while recording ends the copy with noSpace`() {
    lateinit var copy: LiveCopy
    clock = 1_000
    val mic = FakeMic(reads = 400, onRead = { if (it == 100) free = 100L * 1024 * 1024 }, atLimit = { copy.stop() })
    copy = build(openMic = { mic })

    copy.start(1_000)

    assertEquals(listOf("a" to "noSpace"), ended)
    assertEquals("noSpace", copy.ended)
    assertNoFiles()
    assertTrue(ready.isEmpty())
  }

  @Test
  fun `a discard while writing deletes the files and tells nobody`() {
    lateinit var copy: LiveCopy
    clock = 1_000
    val mic = FakeMic(reads = 100, onRead = { if (it == 5) copy.discard() }, atLimit = { copy.stop() })
    copy = build(openMic = { mic })

    copy.start(1_000)

    assertNoFiles()
    assertTrue(ended.isEmpty())
    assertNull(copy.ended)
    assertTrue(copy.over)
  }

  @Test
  fun `twenty quick pauses with a microphone that starts at once stay within 300 ms`() {
    lateinit var copy: LiveCopy
    var pauses = 0
    var segmentStart = 0L
    var recordedMs = 0L
    clock = 0
    val mic = FakeMic(
      reads = 210,
      advanceMs = { clock += 100 },
      // The pause lands 70 ms before the read that carries it returns: that read holds 70 ms too many.
      onRead = {
        if (it % 10 == 0 && pauses < 20) {
          pauses++
          val at = clock - 70
          recordedMs += at - segmentStart
          copy.pause(at)
        }
      },
      onStop = {
        if (it < 20) {
          clock += 500
          segmentStart = clock
          copy.resume(clock)
        }
      },
      atLimit = { copy.stop() },
    )
    copy = build(openMic = { mic })

    copy.start(0)

    val expected = recordedMs + 1_000
    assertEquals(19_600L, expected)
    assertTrue(Math.abs(copy.lengthMs - expected) <= 300)
    assertEquals(21, mic.starts)
  }

  @Test
  fun `a fast microphone clock is not cut back by a pause that carried no extra audio`() {
    lateinit var copy: LiveCopy
    clock = 0
    val mic = FakeMic(
      reads = 20,
      advanceMs = { clock += 90 },
      onRead = { if (it == 10) copy.pause(clock) },
      onStop = { if (it == 0) copy.resume(clock) },
      atLimit = { copy.stop() },
    )
    copy = build(openMic = { mic })

    copy.start(0)

    // 20 reads of 100 ms of samples while the clock moved 90 ms per read: nothing past the pause is taken back.
    assertEquals(2_000L, copy.lengthMs)
  }

  @Test
  fun `a change callback ends the copy with silent at once, without waiting for the periodic check`() {
    lateinit var mic: FakeMic
    lateinit var copy: LiveCopy
    clock = 1_000
    mic = FakeMic(reads = 100, silent = true, watch = true, onRead = { if (it == 3) mic.fireChange() }, atLimit = { copy.stop() })
    copy = build(openMic = { mic }, mainSilenced = { false })

    copy.start(1_000)

    assertEquals(listOf("a" to "silent"), ended)
    assertTrue(mic.released)
  }

  @Test
  fun `with a change callback registered the 30 s check still runs and finds a silence the callback missed`() {
    lateinit var mic: FakeMic
    lateinit var copy: LiveCopy
    clock = 1_000
    mic = FakeMic(reads = 400, silent = false, watch = true, advanceMs = { clock += 100 }, onRead = { if (it == 100) mic.silent = true }, atLimit = { copy.stop() })
    copy = build(openMic = { mic }, mainSilenced = { false })

    copy.start(1_000)

    // No callback ever fired: the periodic check at about 32 s ended it.
    assertEquals(listOf("a" to "silent"), ended)
  }

  @Test
  fun `a slow microphone clock with a pause adds no zeros and no drift`() {
    lateinit var copy: LiveCopy
    clock = 0
    // 100 ms of samples take 101 ms of the phone's clock: 1% slow.
    val mic = FakeMic(
      reads = 200,
      advanceMs = { clock += 101 },
      onRead = { if (it == 100) copy.pause(clock) },
      onStop = { if (it == 0) copy.resume(clock) },
      atLimit = { copy.stop() },
    )
    copy = build(openMic = { mic })

    copy.start(0)

    assertEquals(20_000L, copy.lengthMs)
  }

  @Test
  fun `a pause while the microphone is still starting stays within 300 ms`() {
    lateinit var copy: LiveCopy
    clock = 0
    val mic = FakeMic(
      reads = 11,
      advanceMs = { clock += 100 },
      // The start takes 600 ms and the pause lands 150 ms in.
      onStart = {
        if (clock == 0L) {
          clock = 600
          copy.pause(150)
        }
      },
      onStop = {
        if (it == 0) {
          clock = 1_000
          copy.resume(1_000)
        }
      },
      atLimit = { copy.stop() },
    )
    copy = build(openMic = { mic })

    copy.start(0)

    // 150 ms recorded before the pause, then 10 reads of 100 ms after the resume.
    assertTrue(Math.abs(copy.lengthMs - 1_150) <= 300)
    assertEquals(1_150L, copy.lengthMs)
  }

  @Test
  fun `reads that return nothing do not end the copy or lose what follows`() {
    lateinit var copy: LiveCopy
    clock = 1_000
    val mic = FakeMic(reads = 5, emptyFirst = 3, atLimit = { copy.stop() })
    copy = build(openMic = { mic })

    copy.start(1_000)

    assertEquals(500L, copy.lengthMs)
    assertTrue(ended.isEmpty())
  }

  @Test
  fun `the switch is off until it is set and keeps what was set`() {
    val values = HashMap<String, Boolean>()
    val store = object : LockStartStore {
      override fun getBoolean(key: String) = values[key] ?: false
      override fun putBoolean(key: String, value: Boolean) {
        values[key] = value
      }
    }
    assertFalse(LiveCopyPrefs.enabled(store))
    LiveCopyPrefs.setEnabled(store, true)
    assertTrue(LiveCopyPrefs.enabled(store))
    LiveCopyPrefs.setEnabled(store, false)
    assertFalse(LiveCopyPrefs.enabled(store))
  }
}
