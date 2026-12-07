package expo.modules.lockcard

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class LockStartBeginTest {
  /** Everything runs inline; [deadline] holds the deadline's work so a test decides when it fires. */
  private class Fixture(
    val handshake: StartHandshake = StartHandshake(),
    check: StartOutcome? = null,
    reserveThrows: Boolean = false,
    startServiceThrows: Boolean = false,
    awaitMs: Long = 100,
  ) {
    val done = mutableListOf<StartOutcome>()
    val failures = mutableListOf<Throwable>()
    var vibrations = 0
    var deadline: (() -> Unit)? = null

    val ports = StartPorts(
      check = { check },
      reserve = { if (reserveThrows) throw IllegalStateException("A recording is already in progress") else handshake },
      startService = { if (startServiceThrows) throw IllegalStateException("not allowed to start") },
      startFailed = { e, _ -> failures += e },
      vibrate = { vibrations++ },
      background = { it() },
      main = { it() },
      mainAfter = { _, work -> deadline = work },
      awaitMs = awaitMs,
    )

    fun begin() = LockStart.begin(ports) { done += it }
  }

  @Test
  fun `LockStartBegin_Success_CallsOnDoneOnceWithStarted`() {
    val f = Fixture()
    f.handshake.complete()
    f.begin()
    // The deadline fires after the success: it must not report a second time.
    f.deadline!!.invoke()
    assertEquals(listOf(StartOutcome.STARTED), f.done)
    assertEquals(1, f.vibrations)
    assertTrue(f.failures.isEmpty())
  }

  @Test
  fun `LockStartBegin_Timeout_CallsOnDoneOnceWithStartFailed`() {
    val f = Fixture(awaitMs = 20)
    // The handshake never completes: the await times out, then the deadline fires too.
    f.begin()
    f.deadline!!.invoke()
    assertEquals(listOf(StartOutcome.START_FAILED), f.done)
    assertEquals(0, f.vibrations)
    assertEquals(1, f.failures.size)
  }

  @Test
  fun `LockStartBegin_Deadline_BeforeAwaitEnds_ReportsOnceAndIgnoresTheLateSuccess`() {
    val f = Fixture()
    // A background that hangs: the deadline reports first, the service completes afterwards.
    val late = mutableListOf<() -> Unit>()
    val ports = StartPorts(
      check = { null },
      reserve = { f.handshake },
      startService = {},
      startFailed = { e, _ -> f.failures += e },
      vibrate = { f.vibrations++ },
      background = { late += it },
      main = { it() },
      mainAfter = { _, work -> f.deadline = work },
    )
    LockStart.begin(ports) { f.done += it }
    f.deadline!!.invoke()
    f.handshake.complete()
    late.forEach { it() }
    assertEquals(listOf(StartOutcome.START_FAILED), f.done)
    // The late success must not vibrate, and startFailed ran once (the deadline's).
    assertEquals(0, f.vibrations)
    assertEquals(1, f.failures.size)
  }

  @Test
  fun `LockStartBegin_LateFailureAfterSuccess_DoesNotCallStartFailed`() {
    val f = Fixture()
    f.handshake.complete()
    f.begin()
    f.deadline!!.invoke()
    assertEquals(listOf(StartOutcome.STARTED), f.done)
    assertTrue(f.failures.isEmpty())
  }

  @Test
  fun `LockStartBegin_CheckFails_ReportsItWithoutReserving`() {
    val f = Fixture(check = StartOutcome.NO_SPACE)
    f.begin()
    assertEquals(listOf(StartOutcome.NO_SPACE), f.done)
    assertEquals(null, f.deadline)
  }

  @Test
  fun `LockStartBegin_ReserveThrows_CallsOnDoneOnceWithAlreadyRecording`() {
    val f = Fixture(reserveThrows = true)
    f.begin()
    assertEquals(listOf(StartOutcome.ALREADY_RECORDING), f.done)
    assertTrue(f.failures.isEmpty())
  }

  @Test
  fun `LockStartBegin_StartServiceThrows_CallsStartFailedAndOnDoneOnce`() {
    val f = Fixture(startServiceThrows = true)
    f.begin()
    assertEquals(listOf(StartOutcome.START_FAILED), f.done)
    assertEquals(1, f.failures.size)
    assertEquals(0, f.vibrations)
    assertEquals(null, f.deadline)
  }

  @Test
  fun `StopFromLockScreen_Recording_StopsAndVibratesTwice`() {
    var vibrations = 0
    val stop = PendingStop("a", "file:///a.m4a", 1000, 0, 0, emptyList(), StartedFrom.LOCK_SCREEN)
    val result = LockStart.stopFromLockScreen({ stop }, { vibrations++ })
    assertTrue(result)
    // One call to the vibrator port is the stop pattern, which is two pulses (Haptics.stop).
    assertEquals(1, vibrations)
  }

  @Test
  fun `StopFromLockScreen_Idle_ReturnsFalseNoVibration`() {
    var vibrations = 0
    val result = LockStart.stopFromLockScreen({ null }, { vibrations++ })
    assertEquals(false, result)
    assertEquals(0, vibrations)
  }
}
