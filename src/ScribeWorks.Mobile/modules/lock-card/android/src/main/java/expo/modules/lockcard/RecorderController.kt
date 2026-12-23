package expo.modules.lockcard

import android.content.Context
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaRecorder
import android.os.Build
import android.os.SystemClock
import expo.modules.lockcard.watch.WatchLink
import java.io.File
import java.util.TimeZone
import java.util.UUID

/** Receives the recorder's events. The module registers itself while it exists; the service works without one. */
interface RecorderListener {
  fun onStatus(status: Map<String, Any?>)
  fun onStopped(stop: PendingStop)
  fun onLiveAudio(audio: LiveAudioInfo)
  fun onLiveAudioEnded(id: String, reason: String)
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
  private val slot = HandshakeSlot()
  private var liveCopy: LiveCopy? = null
  private var copyMeta: LiveCopyMeta? = null

  /** Recordings whose copy is still closing: their pending stop stays out of [pendingStops] until `drifted` is told. */
  private val copyHold = CopyHold()
  private val settler = StopSettle()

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

  /** Claims the recording and returns the handshake [begin] completes once it is recording. Refuses a second start. */
  fun reserve(from: StartedFrom = StartedFrom.APP): StartHandshake = synchronized(lock) {
    check(!state.active) { "A recording is already in progress" }
    reserveLocked(from)
    slot.open()
  }

  /** True while a reservation is waiting for the service to begin. */
  val reserved: Boolean get() = synchronized(lock) { slot.isPending }

  /**
   * The service (or the module's timeout) reports a failed start. Discards only when [expected] (or, for the service,
   * the current handshake) is still pending, so a second report or a stale one never touches a newer recording.
   */
  fun startFailed(context: Context, error: Throwable, expected: StartHandshake? = null) {
    val settled = synchronized(lock) { slot.fail(error, expected) }
    if (settled) discard(context)
  }

  /** True once the MediaRecorder is running (a reservation alone does not count). */
  val recording: Boolean get() = synchronized(lock) { recorder != null }

  /** True when a recording is reserved or running. */
  val active: Boolean get() = synchronized(lock) { state.active }

  /**
   * Called by the service once it is in the foreground. Needs the live reservation: with none (timed out, discarded,
   * or already running) it starts nothing. Completes the handshake inside the lock.
   */
  fun begin(context: Context) {
    if (beginLocked(context)) LockStart.refreshTile(context)
  }

  private fun beginLocked(context: Context): Boolean = synchronized(lock) {
    if (!slot.isPending || !state.active || recorder != null) return@synchronized false
    val id = checkNotNull(state.id)
    val dir = File(context.filesDir, "recordings").also { it.mkdirs() }
    val target = File(dir, "$id.m4a")
    var rec: MediaRecorder? = null
    var runningAt = 0L
    try {
      rec = if (Build.VERSION.SDK_INT >= 31) MediaRecorder(context) else @Suppress("DEPRECATION") MediaRecorder()
      rec.setAudioSource(MediaRecorder.AudioSource.MIC)
      rec.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
      rec.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
      rec.setAudioChannels(1)
      rec.setAudioSamplingRate(16_000)
      rec.setAudioEncodingBitRate(64_000)
      rec.setOutputFile(target.absolutePath)
      rec.prepare()
      rec.start()
      runningAt = now()
      recorder = rec
      file = target
      slot.complete()
    } catch (e: Exception) {
      // The caller (startFailed) discards the state; free the recorder and the empty file here.
      try { rec?.release() } catch (_: RuntimeException) {}
      target.delete()
      throw e
    }
    startCopy(context, id, rec, runningAt)
    emitStatus()
    true
  }

  /**
   * Starts the readable copy. Nothing in here may reach the recording: a failure is swallowed, the copy just isn't there.
   * Called with the recorder already running; the microphone is opened on the copy's own thread.
   */
  private fun startCopy(context: Context, id: String, rec: MediaRecorder?, runningAt: Long) {
    try {
      val meta = copyMeta ?: return
      if (Build.VERSION.SDK_INT < 29 || rec == null) return
      if (!LiveCopyPrefs.enabled(context)) return
      val root = context.filesDir
      if (!LiveCopyClock.enoughToStart(root.usableSpace)) return
      val copy = LiveCopy(
        id = id,
        meta = meta,
        root = root,
        openMic = { AudioRecordMic.open()?.let { AudioRecordMic(it) } },
        mainSilenced = { mainSilenced(rec) },
        now = { now() },
        freeBytes = { root.usableSpace },
        onReady = { listener?.onLiveAudio(it) },
        onEnded = { copyId, reason -> listener?.onLiveAudioEnded(copyId, reason) },
      )
      copy.start(runningAt)
      liveCopy = copy
    } catch (_: Throwable) {
      liveCopy = null
    }
  }

  private fun mainSilenced(rec: MediaRecorder): Boolean? =
    if (Build.VERSION.SDK_INT < 29) null else runCatching { rec.activeRecordingConfiguration?.isClientSilenced }.getOrNull()

  private fun reserveLocked(from: StartedFrom) {
    val wall = System.currentTimeMillis()
    val offset = TimeZone.getDefault().getOffset(wall) / 60_000
    copyMeta = LiveCopyMeta(wall, offset, from)
    state.start(UUID.randomUUID().toString(), now(), wall, offset, from)
  }

  // The four actions take an optional expectedId (a watch command's recording id). When set, it must equal the running
  // id, checked under the lock in the same step that applies the action. The card's buttons pass nothing.

  fun pause(context: Context, expectedId: String? = null) {
    val moved = synchronized(lock) {
      val rec = recorder ?: return@synchronized false
      if (!state.matches(expectedId)) return@synchronized false
      if (state.phase != Phase.RECORDING) return@synchronized false
      rec.pause()
      val at = now()
      state.pause(at)
      runCatching { liveCopy?.pause(at) }
      changed(context)
      true
    }
    if (moved) LockStart.refreshTile(context)
  }

  fun resume(context: Context, expectedId: String? = null) {
    val moved = synchronized(lock) {
      val rec = recorder ?: return@synchronized false
      if (!state.matches(expectedId)) return@synchronized false
      if (state.phase != Phase.PAUSED) return@synchronized false
      rec.resume()
      val at = now()
      state.resume(at)
      runCatching { liveCopy?.resume(at) }
      changed(context)
      true
    }
    if (moved) LockStart.refreshTile(context)
  }

  fun bookmark(context: Context, expectedId: String? = null) = synchronized(lock) {
    if (recorder != null && state.matches(expectedId) && state.bookmark(now())) changed(context)
  }

  /** Stops, saves the PendingStop, then emits onStopped, onStatus idle and hands the card on (C7 seam). Null when idle. */
  fun stop(context: Context, expectedId: String? = null): PendingStop? {
    val stop: PendingStop
    val copy: LiveCopy?
    val target: File
    synchronized(lock) {
      val rec = recorder ?: return null
      if (!state.matches(expectedId)) return null
      target = checkNotNull(file)
      copy = liveCopy
      stop = StopFlow.stopLocked(
        copyHold,
        copy?.id,
        stopCopy = { copy?.stop() },
        finishRecorder = { finishRecorder(rec) },
        writeStop = { state.stop(now(), "file://${target.absolutePath}") { PendingStops.append(context, it) } },
      )
      liveCopy = null
      recorder = null
      file = null
    }
    if (copy != null) settleCopy(context, copy, target)
    listener?.onStopped(stop)
    emitStatus()
    StopFlow.endIfIdle({ active }) { RecorderService.instance?.afterStop() ?: RecorderService.cancelCard(context) }
    LockStart.refreshTile(context)
    return stop
  }

  /**
   * Waits for the copy's last buffer and compares its length with the finished m4a's own, off this thread and within
   * 500 ms in all. A copy that did not close in time, or whose m4a can't be measured, drifted. The pending stop is held
   * back until this is done, so `drifted` reaches JS before `onStopped`.
   */
  private fun settleCopy(context: Context, copy: LiveCopy, target: File) {
    settler.settle(
      copyHold,
      copy.id,
      SETTLE_BUDGET_MS,
      check = {
        val closed = copy.awaitClosed(CLOSE_WAIT_MS)
        !copy.over && LiveCopyClock.drifted(closed, copy.lengthMs, m4aDurationMs(target))
      },
      onDrifted = {
        copy.discard()
        LiveCopyFiles.remove(context.filesDir, copy.id)
        listener?.onLiveAudioEnded(copy.id, "drifted")
      },
    )
  }

  private fun m4aDurationMs(file: File): Long? = runCatching {
    val extractor = MediaExtractor()
    try {
      extractor.setDataSource(file.absolutePath)
      (0 until extractor.trackCount)
        .map { extractor.getTrackFormat(it) }
        .firstOrNull { it.containsKey(MediaFormat.KEY_DURATION) }
        ?.getLong(MediaFormat.KEY_DURATION)?.div(1000)
    } finally {
      extractor.release()
    }
  }.getOrNull()

  /** The pending stops JS may see: a stop whose copy is still closing waits until its end is known. */
  fun pendingStops(context: Context): List<PendingStop> = copyHold.visible(PendingStops.list(context))

  fun liveAudio(): LiveAudioInfo? = synchronized(lock) { liveCopy?.audio() }

  /** Copies being written, closing or just stopped belong to a recording that is not over for JS yet. */
  private fun inUse(): Set<String> = synchronized(lock) { LiveCopy.writing() + copyHold.held() + setOfNotNull(liveCopy?.id) }

  fun liveCopies(context: Context): List<LiveCopyInfo> {
    runCatching { LiveCopyFiles.sweep(context.filesDir, PendingStops.file(context)) { inUse() } }
    // List first, read the ids after: a recording that starts in between is left out.
    val found = LiveCopyFiles.list(context.filesDir, emptySet())
    val busy = inUse()
    return found.filter { it.id !in busy }
  }

  /** Removes a copy, also one that is still closing: it is asked to stop and given a moment to let go of its file. */
  fun removeLiveCopy(context: Context, id: String) {
    LiveCopy.writing(id)?.let {
      it.discard()
      it.awaitClosed(REMOVE_WAIT_MS)
    }
    LiveCopyFiles.remove(context.filesDir, id)
  }

  fun recoverLiveCopy(context: Context, id: String) {
    LiveCopyFiles.recover(context.filesDir, id, PendingStops.file(context), inUse())
  }

  /** Stops, deletes the file, writes no pending stop and removes the card. Never calls afterStop(). */
  fun discard(context: Context) {
    val copy: LiveCopy?
    synchronized(lock) {
      copy = liveCopy
      liveCopy = null
      runCatching { copy?.discard() }
      slot.fail(IllegalStateException("The recording was discarded before it started"))
      val rec = recorder
      if (rec != null) finishRecorder(rec)
      file?.delete()
      recorder = null
      file = null
      state.discard()
    }
    // The copy is gone from the list before idle is reported.
    if (copy != null) {
      runCatching { copy.awaitClosed(CLOSE_WAIT_MS) }
      runCatching { LiveCopyFiles.remove(context.filesDir, copy.id) }
    }
    emitStatus()
    StopFlow.endIfIdle({ active }) { RecorderService.instance?.dismiss() ?: RecorderService.cancelCard(context) }
    LockStart.refreshTile(context)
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
    val status = synchronized(lock) { statusLocked() }
    listener?.onStatus(status)
    // The watches get every status, with or without a JS listener.
    WatchLink.onStatus(status)
  }

  private const val CLOSE_WAIT_MS = 300L
  private const val SETTLE_BUDGET_MS = 500L
  private const val REMOVE_WAIT_MS = 1_000L

  fun cardState(): CardState? = synchronized(lock) { state.card(now()) }

  private val IDLE: Map<String, Any?> = mapOf(
    "phase" to "idle",
    "id" to null,
    "elapsedMs" to 0,
    "meteringDb" to null,
    "bookmarkCount" to 0,
  )
}
