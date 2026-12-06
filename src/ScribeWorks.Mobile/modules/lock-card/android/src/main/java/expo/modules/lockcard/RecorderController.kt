package expo.modules.lockcard

import android.content.Context
import android.media.MediaRecorder
import android.os.Build
import android.os.SystemClock
import java.io.File
import java.util.TimeZone
import java.util.UUID

/** Receives the recorder's events. The module registers itself while it exists; the service works without one. */
interface RecorderListener {
  fun onStatus(status: Map<String, Any?>)
  fun onStopped(stop: PendingStop)
}

/**
 * The single in-process owner of the recording: state, MediaRecorder and card. The service hosts it in the foreground;
 * the module and the card's buttons both call it, so a Stop works with no JS running.
 */
object RecorderController {
  @Volatile var listener: RecorderListener? = null

  private val lock = Any()
  private val state = RecorderState()
  private var recorder: MediaRecorder? = null
  private var file: File? = null

  private fun now() = SystemClock.elapsedRealtime()

  fun status(): Map<String, Any?> = synchronized(lock) { statusLocked() }

  private fun statusLocked(): Map<String, Any?> {
    val card = state.card(now()) ?: return IDLE
    return mapOf(
      "phase" to if (card.phase == Phase.PAUSED) "paused" else "recording",
      "id" to state.id,
      "elapsedMs" to card.elapsedMs,
      "meteringDb" to if (card.phase == Phase.RECORDING) recorder?.let { Metering.dbfs(it.maxAmplitude) } else null,
      "bookmarkCount" to card.bookmarkCount,
    )
  }

  /** Claims the recording before the service starts, so start() can resolve with the real status and refuse a second one. */
  fun reserve(): Map<String, Any?> = synchronized(lock) {
    reserveLocked()
    statusLocked()
  }

  /** True once the MediaRecorder is running (a reservation alone does not count). */
  val recording: Boolean get() = synchronized(lock) { recorder != null }

  /** True when a recording is reserved or running. */
  val active: Boolean get() = synchronized(lock) { state.active }

  /** Called by the service once it is in the foreground. Creates the MediaRecorder for a reserved recording. */
  fun begin(context: Context) = synchronized(lock) {
    if (!state.active) reserveLocked()
    if (recorder != null) return@synchronized
    val id = checkNotNull(state.id)
    try {
      val dir = File(context.filesDir, "recordings").also { it.mkdirs() }
      val target = File(dir, "$id.m4a")
      val rec = if (Build.VERSION.SDK_INT >= 31) MediaRecorder(context) else @Suppress("DEPRECATION") MediaRecorder()
      rec.setAudioSource(MediaRecorder.AudioSource.MIC)
      rec.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
      rec.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
      rec.setAudioChannels(1)
      rec.setAudioSamplingRate(16_000)
      rec.setAudioEncodingBitRate(64_000)
      rec.setOutputFile(target.absolutePath)
      rec.prepare()
      rec.start()
      recorder = rec
      file = target
    } catch (e: Exception) {
      state.discard()
      recorder = null
      file = null
      emitStatus()
      throw e
    }
    emitStatus()
  }

  private fun reserveLocked() {
    val wall = System.currentTimeMillis()
    state.start(UUID.randomUUID().toString(), now(), wall, TimeZone.getDefault().getOffset(wall) / 60_000)
  }

  fun pause(context: Context) = synchronized(lock) {
    val rec = recorder ?: return@synchronized
    if (state.pause(now())) {
      rec.pause()
      changed(context)
    }
  }

  fun resume(context: Context) = synchronized(lock) {
    val rec = recorder ?: return@synchronized
    if (state.resume(now())) {
      rec.resume()
      changed(context)
    }
  }

  fun bookmark(context: Context) = synchronized(lock) {
    if (recorder != null && state.bookmark(now())) changed(context)
  }

  /** Stops, saves the PendingStop, then emits onStopped, onStatus idle and hands the card on (C7 seam). Null when idle. */
  fun stop(context: Context): PendingStop? {
    val stop: PendingStop
    synchronized(lock) {
      val rec = recorder ?: return null
      val target = checkNotNull(file)
      finishRecorder(rec)
      stop = state.stop(now(), "file://${target.absolutePath}") { PendingStops.append(context, it) }
      recorder = null
      file = null
    }
    listener?.onStopped(stop)
    emitStatus()
    RecorderService.instance?.afterStop() ?: RecorderService.cancelCard(context)
    return stop
  }

  /** Stops, deletes the file, writes no pending stop and removes the card. Never calls afterStop(). */
  fun discard(context: Context) {
    synchronized(lock) {
      val rec = recorder
      if (rec != null) finishRecorder(rec)
      file?.delete()
      recorder = null
      file = null
      state.discard()
    }
    emitStatus()
    RecorderService.instance?.dismiss() ?: RecorderService.cancelCard(context)
  }

  private fun finishRecorder(rec: MediaRecorder) {
    // stop() throws when no audio was captured yet; the file is still closed by release().
    try { rec.stop() } catch (_: RuntimeException) {}
    rec.release()
  }

  private fun changed(context: Context) {
    val card = state.card(now()) ?: return
    LockCard.update(context, card)
    emitStatus()
  }

  private fun emitStatus() {
    listener?.onStatus(synchronized(lock) { statusLocked() })
  }

  fun cardState(): CardState? = synchronized(lock) { state.card(now()) }

  private val IDLE: Map<String, Any?> = mapOf(
    "phase" to "idle",
    "id" to null,
    "elapsedMs" to 0,
    "meteringDb" to null,
    "bookmarkCount" to 0,
  )
}
