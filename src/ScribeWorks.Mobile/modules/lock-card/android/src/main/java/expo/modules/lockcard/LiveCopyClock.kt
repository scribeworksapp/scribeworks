package expo.modules.lockcard

import kotlin.math.abs
import kotlin.math.max

const val COPY_SAMPLES_PER_MS = 16L

/**
 * The recorded time the readable copy follows, as the controller told it. Times are `SystemClock.elapsedRealtime()`
 * taken right after `rec.start()` and `rec.resume()` returned; `mainBeforeMs` is the recorded time of the segments
 * before this one, so pauses are not in it. Immutable: the controller publishes a new one for each change.
 */
data class CopySegment(val seq: Int, val running: Boolean, val startedAt: Long, val mainBeforeMs: Long)

/**
 * Pure rules for the readable copy. The copy's position is its sample count: inside a segment nothing corrects it, so a
 * microphone clock that is a little off moves the copy and the m4a alike. Only the gap at the start of a segment is
 * filled, or the overshoot of a read past a pause dropped, in the phone's recorded time. The recorder's own `elapsedMs`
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
    else CopySegment(segment.seq + 1, false, at, segment.mainBeforeMs + max(0L, at - segment.startedAt))

  fun resume(segment: CopySegment, at: Long): CopySegment =
    if (segment.running) segment else CopySegment(segment.seq + 1, true, at, segment.mainBeforeMs)

  /** The recorded time at [at] within [segment]: pauses are not in it. */
  fun recordedAt(segment: CopySegment, at: Long): Long = segment.mainBeforeMs + max(0L, at - segment.startedAt)

  /**
   * Samples between the end of what was written and the first sample of a microphone that has just started: positive
   * means that many zeros, negative that many samples to drop from the next reads. Both sides are in the phone's
   * recorded time ([lastPositionMs] is the recorded time at the end of the last read, or 0 before the first), so
   * what a slow or fast microphone clock did to the samples written before is never corrected.
   */
  fun gapSamples(segment: CopySegment, firstSampleAt: Long, lastPositionMs: Long): Long =
    (recordedAt(segment, firstSampleAt) - lastPositionMs) * COPY_SAMPLES_PER_MS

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
   * The first check of a segment comes after 1 s of the copy's microphone, the later ones every 30 s, callback or not: a callback only makes a check come sooner. [lastCheckAt] is
   * the time of the previous check, null before the first.
   */
  fun silenceCheckDue(now: Long, micStartedAt: Long, lastCheckAt: Long?): Boolean =
    if (lastCheckAt == null || lastCheckAt < micStartedAt) now - micStartedAt >= FIRST_SILENCE_CHECK_MS
    else now - lastCheckAt >= SILENCE_CHECK_EVERY_MS

  /** Only a clear difference ends the copy; a capture whose state can't be read says nothing. */
  fun silencedDiffer(main: Boolean?, copy: Boolean?): Boolean = main != null && copy != null && main != copy
}
