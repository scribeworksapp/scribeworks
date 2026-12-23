package expo.modules.lockcard

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

const val COPY_SAMPLES_PER_MS = 16L

/**
 * The recorded time the readable copy follows, as the controller told it. Times are `SystemClock.elapsedRealtime()`
 * taken right after `rec.start()` and `rec.resume()` returned; `mainBeforeMs` is the recorded time of the segments
 * before this one, so pauses are not in it. Immutable: the controller publishes a new one for each change.
 */
data class CopySegment(
  val seq: Int,
  val running: Boolean,
  val startedAt: Long,
  val mainBeforeMs: Long,
  /** When the latest pause began; 0 before the first. */
  val pausedAt: Long = 0,
)

/**
 * Pure rules for the readable copy. The copy's position is its sample count: inside a segment nothing corrects it, so a
 * microphone clock that is a little off moves the copy and the m4a alike. Only the start of a segment is aligned, by
 * writing zeros for the time between the recorder running and the copy's first sample. The recorder's own `elapsedMs`
 * is not used anywhere: its clock starts when the recording is reserved, up to seconds before the m4a does.
 */
object LiveCopyClock {
  const val READY_STEP_MS = 30_000L
  const val DRIFT_LIMIT_MS = 500L
  const val MIN_FREE_TO_START_BYTES = 500L * 1024 * 1024
  const val MIN_FREE_WHILE_BYTES = 200L * 1024 * 1024
  const val FIRST_SILENCE_CHECK_MS = 1_000L
  const val SILENCE_CHECK_EVERY_MS = 30_000L

  fun begin(runningAt: Long) = CopySegment(0, true, runningAt, 0)

  fun pause(segment: CopySegment, at: Long): CopySegment =
    if (!segment.running) segment
    else CopySegment(segment.seq + 1, false, at, segment.mainBeforeMs + max(0L, at - segment.startedAt), at)

  fun resume(segment: CopySegment, at: Long): CopySegment =
    if (segment.running) segment else CopySegment(segment.seq + 1, true, at, segment.mainBeforeMs, segment.pausedAt)

  /** Zero samples to write before the first real sample of a running segment, which was captured at [firstSampleAt]. */
  fun zerosBefore(segment: CopySegment, firstSampleAt: Long, written: Long): Long {
    val positionMs = segment.mainBeforeMs + max(0L, firstSampleAt - segment.startedAt)
    return max(0L, positionMs * COPY_SAMPLES_PER_MS - written)
  }

  /**
   * The samples the last read before a pause carried from after the pause began: it ended at [lastReadEndAt] with
   * [lastReadSamples] samples, and the recorder paused at [pausedAt]. At most the whole read.
   */
  fun overshootSamples(pausedAt: Long, lastReadEndAt: Long, lastReadSamples: Int): Long =
    min(max(0L, lastReadEndAt - pausedAt), lastReadSamples / COPY_SAMPLES_PER_MS) * COPY_SAMPLES_PER_MS

  /**
   * Samples to drop from the first reads of a restarted segment: the copy is past the recorded position, but only the
   * [overshoot] of the read that ran over the pause is taken back. What a fast microphone clock adds stays, as in the m4a.
   */
  fun dropAfterRestart(segment: CopySegment, firstSampleAt: Long, written: Long, overshoot: Long): Long {
    val positionMs = segment.mainBeforeMs + max(0L, firstSampleAt - segment.startedAt)
    return min(max(0L, written - positionMs * COPY_SAMPLES_PER_MS), overshoot)
  }

  fun lengthMs(written: Long): Long = written / COPY_SAMPLES_PER_MS

  /** The readable time for [written] samples: whole steps of 30 s. */
  fun readyMs(written: Long): Long = lengthMs(written) / READY_STEP_MS * READY_STEP_MS

  /** The new readable time when another 30 s are ready since [announced], else null. Never goes down. */
  fun readyAdvance(written: Long, announced: Long): Long? = readyMs(written).takeIf { it > announced }

  /**
   * Whether the copy drifted from the finished m4a. Both lengths come from the sample clock of the same microphone, so
   * no wall clock enters. Not known in time, or no m4a length, counts as drifted.
   */
  fun drifted(closedInTime: Boolean, copyMs: Long, mainMs: Long?): Boolean =
    !closedInTime || mainMs == null || abs(copyMs - mainMs) > DRIFT_LIMIT_MS

  fun enoughToStart(freeBytes: Long): Boolean = freeBytes >= MIN_FREE_TO_START_BYTES

  fun enoughWhileRecording(freeBytes: Long): Boolean = freeBytes >= MIN_FREE_WHILE_BYTES

  /**
   * The first check of a segment comes after 1 s of the copy's microphone, the later ones every 30 s when [periodic] (no change callback to rely on). [lastCheckAt] is
   * the time of the previous check, null before the first.
   */
  fun silenceCheckDue(now: Long, micStartedAt: Long, lastCheckAt: Long?, periodic: Boolean = true): Boolean =
    if (lastCheckAt == null || lastCheckAt < micStartedAt) now - micStartedAt >= FIRST_SILENCE_CHECK_MS
    else periodic && now - lastCheckAt >= SILENCE_CHECK_EVERY_MS

  /** Only a clear difference ends the copy; a capture whose state can't be read says nothing. */
  fun silencedDiffer(main: Boolean?, copy: Boolean?): Boolean = main != null && copy != null && main != copy
}
