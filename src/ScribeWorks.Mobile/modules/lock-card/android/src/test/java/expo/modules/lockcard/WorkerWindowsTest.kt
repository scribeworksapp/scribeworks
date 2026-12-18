package expo.modules.lockcard

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class WorkerWindowsTest {
  private class Call(val name: String, val spec: WindowConstraintSpec)

  private fun schedule(reason: String, delayMs: Long, calls: MutableList<Call>) =
    WorkerWindows.schedule({ name, spec -> calls += Call(name, spec) }, reason, delayMs)

  @Test
  fun WorkerWindows_ConstraintPerReason() {
    val calls = mutableListOf<Call>()
    schedule("wifi", 123, calls)
    schedule("network", 123, calls)
    schedule("charging", 123, calls)
    schedule("later", 90_000, calls)
    val U = WindowConstraintSpec.Network.UNMETERED
    val C = WindowConstraintSpec.Network.CONNECTED
    assertEquals(WindowConstraintSpec(U, false, 123), calls[0].spec)
    assertEquals(WindowConstraintSpec(C, false, 123), calls[1].spec)
    assertEquals(WindowConstraintSpec(C, true, 123), calls[2].spec)
    assertEquals(WindowConstraintSpec(C, false, 90_000), calls[3].spec)
  }

  @Test
  fun WorkerWindows_UnknownReasonIsRefused() {
    val thrown = runCatching { schedule("soon", 0, mutableListOf()) }.exceptionOrNull()
    assertTrue(thrown is IllegalArgumentException)
  }

  @Test
  fun WorkerWindows_UniqueReplace() {
    val calls = mutableListOf<Call>()
    schedule("wifi", 0, calls)
    schedule("later", 1000, calls)
    assertEquals(listOf("locked-sync-window", "locked-sync-window"), calls.map { it.name })
  }
}
