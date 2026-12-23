package expo.modules.lockcard

import android.content.Context
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecordingConfiguration
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Build
import java.io.File
import java.io.IOException
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.locks.LockSupport

/** The copy's microphone. A port so the loop runs on the JVM; [AudioRecordMic] is the real one. */
interface MicInput {
  /** True once capturing. */
  fun start(): Boolean

  /** Blocks for the next samples. Negative on an error. */
  fun read(into: ShortArray): Int

  fun stop()

  fun release()

  /** Whether the system silences this capture; null when it can't be read. */
  fun silenced(): Boolean?

  /** Calls [changed] whenever the system's capture state changes. False when it can't tell (below API 29). */
  fun watchSilence(changed: () -> Unit): Boolean = false

  fun unwatchSilence() {}
}

class AudioRecordMic(private val rec: AudioRecord) : MicInput {
  private var callback: AudioManager.AudioRecordingCallback? = null

  override fun start(): Boolean {
    rec.startRecording()
    return rec.recordingState == AudioRecord.RECORDSTATE_RECORDING
  }

  override fun read(into: ShortArray): Int = rec.read(into, 0, into.size)

  override fun stop() = rec.stop()

  override fun release() = rec.release()

  override fun silenced(): Boolean? =
    if (Build.VERSION.SDK_INT < 29) null else runCatching { rec.activeRecordingConfiguration?.isClientSilenced }.getOrNull()

  override fun watchSilence(changed: () -> Unit): Boolean {
    if (Build.VERSION.SDK_INT < 29) return false
    return runCatching {
      val cb = object : AudioManager.AudioRecordingCallback() {
        override fun onRecordingConfigChanged(configs: MutableList<AudioRecordingConfiguration>?) = changed()
      }
      rec.registerAudioRecordingCallback({ it.run() }, cb)
      callback = cb
      true
    }.getOrDefault(false)
  }

  override fun unwatchSilence() {
    val cb = callback ?: return
    callback = null
    if (Build.VERSION.SDK_INT >= 29) rec.unregisterAudioRecordingCallback(cb)
  }

  companion object {
    /** Null when the microphone can't be opened. Opens on the calling thread: never call it where a start waits. */
    fun open(): AudioRecord? {
      val buffer = maxOf(AudioRecord.getMinBufferSize(16_000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT), 32_000)
      val rec = AudioRecord(MediaRecorder.AudioSource.MIC, 16_000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, buffer)
      if (rec.state == AudioRecord.STATE_INITIALIZED) return rec
      rec.release()
      return null
    }
  }
}

/** The switch, kept by native so a lock-screen start with no JS running knows it. Off by default. */
object LiveCopyPrefs {
  const val NAME = "scribeworks.livecopy"
  const val KEY_ENABLED = "enabled"

  fun enabled(store: LockStartStore): Boolean = store.getBoolean(KEY_ENABLED)

  fun setEnabled(store: LockStartStore, value: Boolean) = store.putBoolean(KEY_ENABLED, value)

  /** Before the first unlock the storage can't be read: the switch reads as off, and nothing is written. */
  fun enabled(context: Context): Boolean = LockStartPrefs.unlocked(context) && enabled(store(context))

  fun setEnabled(context: Context, value: Boolean) = setEnabled(store(context), value)

  private fun store(context: Context): LockStartStore {
    val prefs = context.getSharedPreferences(NAME, Context.MODE_PRIVATE)
    return object : LockStartStore {
      override fun getBoolean(key: String) = prefs.getBoolean(key, false)
      override fun putBoolean(key: String, value: Boolean) = prefs.edit().putBoolean(key, value).apply()
    }
  }
}

/**
 * One readable copy of the recording in progress, written on its own thread. It never calls into the controller and
 * never takes its lock: the controller tells it start, pause, resume and stop, and reads its state from volatile
 * fields. Whatever goes wrong here ends the copy with a reason and nothing else; the recording is not told.
 */
class LiveCopy(
  val id: String,
  private val meta: LiveCopyMeta,
  private val root: File,
  private val openMic: () -> MicInput?,
  private val mainSilenced: () -> Boolean?,
  private val now: () -> Long,
  private val freeBytes: () -> Long,
  private val onReady: (LiveAudioInfo) -> Unit,
  private val onEnded: (String, String) -> Unit,
  private val launch: (Runnable) -> Unit = { Thread(it, "live-copy").start() },
) {
  @Volatile private var segment: CopySegment = LiveCopyClock.begin(0)
  @Volatile private var stopped = false
  @Volatile private var discarded = false
  @Volatile private var open = false
  @Volatile private var written = 0L
  @Volatile private var ready = 0L
  @Volatile private var endReason: String? = null
  @Volatile private var silenceHint = false
  private val closed = CountDownLatch(1)
  @Volatile private var worker: Thread? = null

  val lengthMs: Long get() = LiveCopyClock.lengthMs(written)

  /** The reason the copy ended early, null while it runs or when it finished with the recording. */
  val ended: String? get() = endReason

  /** True once the copy ended early or was removed: the recording's end has nothing to compare. */
  val over: Boolean get() = endReason != null || discarded

  /** The readable file once the microphone is open, null before and after. */
  fun audio(): LiveAudioInfo? = if (open && !over && !stopped) info() else null

  private fun info() = LiveAudioInfo(id, "file://${LiveCopyFiles.wav(root, id).absolutePath}", LiveCopyFiles.HEADER_BYTES, ready)

  /** [runningAt]: the time right after the recorder's start returned. */
  fun start(runningAt: Long) {
    segment = LiveCopyClock.begin(runningAt)
    active[id] = this
    try {
      launch(Runnable { work() })
    } catch (t: Throwable) {
      active.remove(id)
      closed.countDown()
      throw t
    }
  }

  fun pause(at: Long) {
    segment = LiveCopyClock.pause(segment, at)
    LockSupport.unpark(worker)
  }

  fun resume(at: Long) {
    segment = LiveCopyClock.resume(segment, at)
    LockSupport.unpark(worker)
  }

  /** Asks the thread to finish with what it has. Never blocks. */
  fun stop() {
    stopped = true
    LockSupport.unpark(worker)
  }

  /** Stops and deletes the files once the thread is done; no event. */
  fun discard() {
    discarded = true
    stop()
  }

  /** True when the thread finished within [timeoutMs]. */
  fun awaitClosed(timeoutMs: Long): Boolean = closed.await(timeoutMs, TimeUnit.MILLISECONDS)

  private fun work() {
    worker = Thread.currentThread()
    var mic: MicInput? = null
    var out: RandomAccessFile? = null
    var reason: String? = null
    try {
      if (stopped) return
      mic = openMic()
      if (mic == null) {
        reason = "failed"
        return
      }
      if (stopped) return
      LiveCopyFiles.liveDir(root).mkdirs()
      LiveCopyFiles.meta(root, id).writeText(meta.encode())
      out = RandomAccessFile(LiveCopyFiles.wav(root, id), "rw").also { it.write(LiveCopyFiles.header(0)) }
      open = true
      reason = loop(mic, out)
    } catch (t: Throwable) {
      reason = if (t is IOException && !LiveCopyClock.enoughWhileRecording(runCatching { freeBytes() }.getOrDefault(0L))) "noSpace" else "failed"
    } finally {
      finish(mic, out, reason)
    }
  }

  private fun finish(mic: MicInput?, out: RandomAccessFile?, reason: String?) {
    try {
      runCatching { mic?.unwatchSilence() }
      runCatching { mic?.stop() }
      runCatching { mic?.release() }
      runCatching {
        out?.seek(0)
        out?.write(LiveCopyFiles.header(written * 2))
      }
      runCatching { out?.close() }
      endReason = if (discarded) null else reason
      if (reason != null || discarded) runCatching { LiveCopyFiles.remove(root, id) }
      if (reason != null && !discarded) runCatching { onEnded(id, reason) }
    } finally {
      active.remove(id, this)
      closed.countDown()
    }
  }

  /** Returns the reason the copy ended early, or null when it ran until it was stopped. */
  private fun loop(mic: MicInput, out: RandomAccessFile): String? {
    val samples = ShortArray(CHUNK)
    val bytes = ByteBuffer.allocate(CHUNK * 2).order(ByteOrder.LITTLE_ENDIAN)
    val watching = mic.watchSilence {
      silenceHint = true
      LockSupport.unpark(worker)
    }
    var micOn = false
    var seq = -1
    var micStartedAt = 0L
    var lastCheckAt: Long? = null
    var announced = 0L
    var lastReadEndAt = 0L
    var lastReadSamples = 0
    var skip = 0L
    while (!stopped) {
      val s = segment
      if (!s.running) {
        if (micOn) {
          mic.stop()
          micOn = false
        }
        LockSupport.park(this)
        continue
      }
      if (micOn && s.seq != seq) {
        mic.stop()
        micOn = false
      }
      if (!micOn) {
        if (!mic.start()) return "failed"
        micStartedAt = now()
        micOn = true
        seq = s.seq
        writeZeros(out, LiveCopyClock.zerosBefore(s, micStartedAt, written))
        skip = if (s.seq == 0) 0 else
          LiveCopyClock.dropAfterRestart(s, micStartedAt, written, LiveCopyClock.overshootSamples(s.pausedAt, lastReadEndAt, lastReadSamples))
      }
      val n = mic.read(samples)
      if (n < 0) return "failed"
      if (n == 0) {
        LockSupport.parkNanos(this, IDLE_NANOS)
        continue
      }
      lastReadEndAt = now()
      lastReadSamples = n
      val from = minOf(skip, n.toLong()).toInt()
      skip -= from
      if (n > from) {
        bytes.clear()
        bytes.asShortBuffer().put(samples, from, n - from)
        out.write(bytes.array(), 0, (n - from) * 2)
        written += n - from
      }
      val step = LiveCopyClock.readyAdvance(written, announced)
      if (step != null) {
        if (!LiveCopyClock.enoughWhileRecording(freeBytes())) return "noSpace"
        announced = step
        ready = step
        runCatching { onReady(info()) }
      }
      val at = lastReadEndAt
      val hinted = silenceHint
      silenceHint = false
      if (hinted || LiveCopyClock.silenceCheckDue(at, micStartedAt, lastCheckAt, periodic = !watching)) {
        lastCheckAt = at
        if (LiveCopyClock.silencedDiffer(runCatching { mainSilenced() }.getOrNull(), mic.silenced())) return "silent"
      }
    }
    return null
  }

  private fun writeZeros(out: RandomAccessFile, count: Long) {
    var left = count
    val zeros = ByteArray(CHUNK * 2)
    while (left > 0) {
      val n = minOf(left, CHUNK.toLong()).toInt()
      out.write(zeros, 0, n * 2)
      written += n
      left -= n
    }
  }

  companion object {
    private const val CHUNK = 1_600
    private const val IDLE_NANOS = 20_000_000L

    private val active = ConcurrentHashMap<String, LiveCopy>()

    /** The copies whose thread is still running. */
    fun writing(): Set<String> = active.keys.toSet()

    fun writing(id: String): LiveCopy? = active[id]
  }
}

/** What `getLiveAudio` and `onLiveAudio` carry (C1). */
data class LiveAudioInfo(val id: String, val uri: String, val dataOffset: Int, val readyMs: Long) {
  fun toMap(): Map<String, Any> = mapOf("id" to id, "uri" to uri, "dataOffset" to dataOffset, "readyMs" to readyMs)
}
