package expo.modules.lockcard

import android.content.ActivityNotFoundException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class RecordEntryFlowTest {
  /** Records every port call in order. [dismissal] decides how the keyguard request ends; null leaves it pending. */
  private class Fixture(
    val dismissal: Boolean? = true,
    val openSucceeds: Boolean = true,
    val alive: Boolean = true,
    val beginCompletes: Boolean = true,
  ) {
    val calls = mutableListOf<String>()
    var pendingBegin: (() -> Unit)? = null
    var pendingDismissed: (() -> Unit)? = null

    val ports = RecordEntryPorts(
      stop = { calls += "stop" },
      dismissKeyguard = { onDismissed, onFailed ->
        calls += "dismissKeyguard"
        when (dismissal) {
          true -> onDismissed()
          false -> onFailed()
          null -> pendingDismissed = onDismissed
        }
      },
      begin = { onDone ->
        calls += "begin"
        if (beginCompletes) onDone() else pendingBegin = onDone
      },
      openSetup = {
        calls += "openSetup"
        if (!openSucceeds) throw ActivityNotFoundException()
      },
      isAlive = { alive },
      finish = { calls += "finish" },
    )
  }

  @Test
  fun `run_Stop_StopsAndFinishesWithoutStarting`() {
    val f = Fixture()
    RecordEntryFlow.run(TileAction.STOP, f.ports)
    assertEquals(listOf("stop", "finish"), f.calls)
  }

  @Test
  fun `run_UnlockOnly_FinishesWithoutStarting`() {
    val f = Fixture()
    RecordEntryFlow.run(TileAction.UNLOCK_ONLY, f.ports)
    assertEquals(listOf("finish"), f.calls)
  }

  @Test
  fun `run_UnlockThenStart_StartsOnlyAfterTheKeyguardIsDismissed`() {
    val f = Fixture(dismissal = null)
    RecordEntryFlow.run(TileAction.UNLOCK_THEN_START, f.ports)
    assertEquals(listOf("dismissKeyguard"), f.calls)
    f.pendingDismissed!!.invoke()
    assertEquals(listOf("dismissKeyguard", "begin", "finish"), f.calls)
  }

  @Test
  fun `run_UnlockThenStart_Cancelled_FinishesWithoutStarting`() {
    val f = Fixture(dismissal = false)
    RecordEntryFlow.run(TileAction.UNLOCK_THEN_START, f.ports)
    assertEquals(listOf("dismissKeyguard", "finish"), f.calls)
  }

  @Test
  fun `run_UnlockThenStart_DismissedAfterDestroy_DoesNotStart`() {
    val f = Fixture(alive = false)
    RecordEntryFlow.run(TileAction.UNLOCK_THEN_START, f.ports)
    assertEquals(listOf("dismissKeyguard", "finish"), f.calls)
  }

  @Test
  fun `run_UnlockThenOpenSetup_DismissedAfterDestroy_DoesNotOpen`() {
    val f = Fixture(alive = false)
    RecordEntryFlow.run(TileAction.UNLOCK_THEN_OPEN_SETUP, f.ports)
    assertEquals(listOf("dismissKeyguard", "finish"), f.calls)
  }

  @Test
  fun `launch_AliasWhileTileStartPending_IsIgnored`() {
    val f = Fixture(beginCompletes = false)
    val flow = RecordEntryFlow()
    assertTrue(flow.launch(TileAction.START, f.ports))
    assertFalse(flow.launch(TileAction.UNLOCK_ONLY, f.ports))
    assertEquals(listOf("begin"), f.calls)
  }

  @Test
  fun `tryOpen_ThrowsActivityNotFound_ReturnsFalse`() {
    assertFalse(RecordEntryFlow.tryOpen { throw ActivityNotFoundException() })
    assertTrue(RecordEntryFlow.tryOpen { })
  }

  @Test
  fun `run_UnlockThenOpenSetup_OpensSetupAfterDismissThenFinishes`() {
    val f = Fixture(dismissal = null)
    RecordEntryFlow.run(TileAction.UNLOCK_THEN_OPEN_SETUP, f.ports)
    assertEquals(listOf("dismissKeyguard"), f.calls)
    f.pendingDismissed!!.invoke()
    assertEquals(listOf("dismissKeyguard", "openSetup", "finish"), f.calls)
  }

  @Test
  fun `run_UnlockThenOpenSetup_Cancelled_FinishesWithoutOpening`() {
    val f = Fixture(dismissal = false)
    RecordEntryFlow.run(TileAction.UNLOCK_THEN_OPEN_SETUP, f.ports)
    assertEquals(listOf("dismissKeyguard", "finish"), f.calls)
  }

  @Test
  fun `run_UnlockThenOpenSetup_OpenFails_Finishes`() {
    val f = Fixture(openSucceeds = false)
    RecordEntryFlow.run(TileAction.UNLOCK_THEN_OPEN_SETUP, f.ports)
    assertEquals(listOf("dismissKeyguard", "openSetup", "finish"), f.calls)
  }

  @Test
  fun `run_Start_Begins`() {
    val f = Fixture(beginCompletes = false)
    RecordEntryFlow.run(TileAction.START, f.ports)
    assertEquals(listOf("begin"), f.calls)
    f.pendingBegin!!.invoke()
    assertEquals(listOf("begin", "finish"), f.calls)
  }

  @Test
  fun `launch_WhilePending_IsIgnored`() {
    val f = Fixture(beginCompletes = false)
    val flow = RecordEntryFlow()
    assertTrue(flow.launch(TileAction.START, f.ports))
    assertFalse(flow.launch(TileAction.START, f.ports))
    assertFalse(flow.launch(TileAction.STOP, f.ports))
    assertEquals(listOf("begin"), f.calls)
  }

  @Test
  fun `launch_AfterSettled_RoutesAgain`() {
    val f = Fixture()
    val flow = RecordEntryFlow()
    assertTrue(flow.launch(TileAction.START, f.ports))
    assertTrue(flow.launch(TileAction.STOP, f.ports))
    assertEquals(listOf("begin", "finish", "stop", "finish"), f.calls)
  }

  @Test
  fun `phaseOf_RecordingPausedIdle_MapsToPhase`() {
    assertEquals(Phase.RECORDING, RecordEntryFlow.phaseOf(mapOf("phase" to "recording")))
    assertEquals(Phase.PAUSED, RecordEntryFlow.phaseOf(mapOf("phase" to "paused")))
    assertNull(RecordEntryFlow.phaseOf(mapOf("phase" to "idle")))
    assertNull(RecordEntryFlow.phaseOf(emptyMap()))
  }
}
