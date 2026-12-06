package expo.modules.lockcard

import org.junit.Assert.assertEquals
import org.junit.Test

class StartedFromTest {
  @Test
  fun `wire values`() {
    assertEquals("app", StartedFrom.APP.wire)
    assertEquals("lockScreen", StartedFrom.LOCK_SCREEN.wire)
  }

  @Test
  fun `unknown or missing reads as app`() {
    assertEquals(StartedFrom.LOCK_SCREEN, StartedFrom.fromWire("lockScreen"))
    assertEquals(StartedFrom.APP, StartedFrom.fromWire(null))
    assertEquals(StartedFrom.APP, StartedFrom.fromWire("other"))
  }
}
