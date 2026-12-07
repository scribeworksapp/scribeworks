package expo.modules.lockcard

import java.util.concurrent.CompletableFuture
import java.util.concurrent.ExecutionException
import java.util.concurrent.TimeUnit
import kotlin.math.log10
import kotlin.math.max

const val MAX_BOOKMARKS = 1000

/** The text the card shows for a state. No title, name or transcript ever goes through here. */
object CardText {
  fun title(card: CardState): String = if (card.phase == Phase.PAUSED) "Paused" else "Recording"

  /** Null while recording with no bookmarks: the chronometer shows the time. */
  fun text(card: CardState): String? {
    val marks = when (card.bookmarkCount) {
      0 -> null
      1 -> "1 bookmark"
      else -> "${card.bookmarkCount} bookmarks"
    }
    if (card.phase == Phase.PAUSED) {
      val time = "Paused · ${formatClock(card.elapsedMs)}"
      return if (marks == null) time else "$time · $marks"
    }
    return marks
  }

  fun formatClock(elapsedMs: Long): String {
    val seconds = elapsedMs / 1000
    return "${seconds / 60}:${(seconds % 60).toString().padStart(2, '0')}"
  }
}

/** Recorded time with pauses excluded, plus the bookmarks taken so far. Times are monotonic milliseconds. */
class ElapsedClock {
  private var before = 0L
  private var segmentStart = 0L
  private var running = false
  private val marks = ArrayList<Long>()

  val bookmarks: List<Long> get() = marks.toList()

  fun start(now: Long) {
    before = 0
    segmentStart = now
    running = true
    marks.clear()
  }

  fun pause(now: Long) {
    if (!running) return
    before += now - segmentStart
    running = false
  }

  fun resume(now: Long) {
    if (running) return
    segmentStart = now
    running = true
  }

  fun elapsed(now: Long): Long = if (running) before + (now - segmentStart) else before

  /** Returns false when the 1000-mark limit is reached and the mark is ignored. */
  fun bookmark(now: Long): Boolean {
    if (marks.size >= MAX_BOOKMARKS) return false
    marks.add(elapsed(now))
    return true
  }
}

/** The recording's phase, id and clock. Pure: the service owns the MediaRecorder and calls this. */
class RecorderState {
  private val clock = ElapsedClock()

  var phase: Phase? = null
    private set
  var id: String? = null
    private set
  private var startedAtMs = 0L
  private var utcOffsetMinutes = 0
  private var startedFrom = StartedFrom.APP

  val active: Boolean get() = phase != null

  /** Refused (IllegalStateException) while a recording is in progress. */
  fun start(id: String, now: Long, wallMs: Long, utcOffsetMinutes: Int, from: StartedFrom = StartedFrom.APP) {
    check(!active) { "Already recording" }
    this.id = id
    this.startedAtMs = wallMs
    this.utcOffsetMinutes = utcOffsetMinutes
    this.startedFrom = from
    phase = Phase.RECORDING
    clock.start(now)
  }

  fun pause(now: Long): Boolean {
    if (phase != Phase.RECORDING) return false
    clock.pause(now)
    phase = Phase.PAUSED
    return true
  }

  fun resume(now: Long): Boolean {
    if (phase != Phase.PAUSED) return false
    clock.resume(now)
    phase = Phase.RECORDING
    return true
  }

  fun bookmark(now: Long): Boolean = active && clock.bookmark(now)

  fun elapsed(now: Long): Long = if (active) clock.elapsed(now) else 0

  fun card(now: Long): CardState? =
    phase?.let { CardState(it, clock.elapsed(now), clock.bookmarks.size) }

  /** Ends the recording and hands the PendingStop to [sink] (which must persist it) before returning it. */
  fun stop(now: Long, fileUri: String, sink: (PendingStop) -> Unit): PendingStop {
    val stopId = checkNotNull(id) { "Not recording" }
    val stop = PendingStop(
      id = stopId,
      fileUri = fileUri,
      durationMs = max(1L, clock.elapsed(now)),
      startedAtMs = startedAtMs,
      utcOffsetMinutes = utcOffsetMinutes,
      bookmarksMs = clock.bookmarks,
      startedFrom = startedFrom,
    )
    sink(stop)
    reset()
    return stop
  }

  fun discard() = reset()

  /** True when no [expectedId] is given (the card's buttons) or it is the running recording's id. */
  fun matches(expectedId: String?): Boolean = expectedId == null || expectedId == id

  private fun reset() {
    phase = null
    id = null
  }
}

object Metering {
  /** MediaRecorder.getMaxAmplitude() (0..32767) to dBFS, -160..0. */
  fun dbfs(amplitude: Int): Double =
    if (amplitude <= 0) -160.0 else maxOf(-160.0, minOf(0.0, 20 * log10(amplitude / 32767.0)))
}

/**
 * start() settles only after the service is in the foreground and the recorder has started. The service completes or
 * fails it; the caller waits. Pure, so the ordering is tested on the JVM.
 */
class StartHandshake {
  private val result = CompletableFuture<Unit>()

  fun complete() { result.complete(Unit) }

  fun fail(error: Throwable) { result.completeExceptionally(error) }

  /** Returns once complete() ran; throws the failure from fail(), or IllegalStateException on timeout. */
  fun await(timeoutMs: Long) {
    try {
      result.get(timeoutMs, TimeUnit.MILLISECONDS)
    } catch (e: ExecutionException) {
      throw e.cause ?: e
    } catch (e: java.util.concurrent.TimeoutException) {
      throw IllegalStateException("The recorder did not start in time", e)
    }
  }
}

/**
 * The one pending start. Not thread-safe by itself: the controller calls it under its lock, so a timeout cleanup and
 * the service's begin cannot interleave. With no pending start, a late begin does nothing.
 */
class HandshakeSlot {
  private var pending: StartHandshake? = null

  val isPending: Boolean get() = pending != null

  fun open(): StartHandshake = StartHandshake().also { pending = it }

  /** The live handshake, or null when none (never opened, already settled, timed out or discarded). */
  fun current(): StartHandshake? = pending

  /** Completes and clears the pending handshake. False when there was none. */
  fun complete(): Boolean {
    val h = pending ?: return false
    pending = null
    h.complete()
    return true
  }

  /** Fails and clears the pending handshake when it is [expected] (or any, when null). True when this call settled it. */
  fun fail(error: Throwable, expected: StartHandshake? = null): Boolean {
    val h = pending ?: return false
    if (expected != null && expected !== h) return false
    pending = null
    h.fail(error)
    return true
  }
}
