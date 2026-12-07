package expo.modules.lockcard

import org.junit.Assert.assertEquals
import org.junit.Test

class LockedSyncActionsTest {
  @Test
  fun `the hand-over action RecorderService sends is the one the service treats as CONTINUE`() {
    assertEquals(StartKind.CONTINUE, StartKind.fromAction(RecorderService.CONTINUE_AFTER_STOP))
  }
}
