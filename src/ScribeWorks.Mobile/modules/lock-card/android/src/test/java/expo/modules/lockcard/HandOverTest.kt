package expo.modules.lockcard

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class HandOverTest {
  @Test
  fun `a started service is a hand-over`() {
    assertTrue(HandOver.run({}, { throw AssertionError("not refused") }))
  }

  @Test
  fun `a missing class falls back to cancelling the card`() {
    val refused = mutableListOf<Throwable>()
    assertFalse(HandOver.run({ throw ClassNotFoundException("x") }, { refused += it }))
    assertEquals(1, refused.size)
  }

  @Test
  fun `a background start refusal does not crash Stop`() {
    val refused = mutableListOf<Throwable>()
    assertFalse(HandOver.run({ throw IllegalStateException("ForegroundServiceStartNotAllowedException") }, { refused += it }))
    assertFalse(HandOver.run({ throw SecurityException("missing permission") }, { refused += it }))
    assertEquals(2, refused.size)
  }
}

class ObservedEventsTest {
  @Test
  fun `the sink detaches only when the last observed event name is gone`() {
    var attached = 0
    var detached = 0
    val observed = ObservedEvents({ attached++ }, { detached++ })
    observed.started() // window
    observed.started() // action
    observed.started() // thermal
    assertEquals(1, attached)
    observed.stopped() // thermal removed
    assertEquals("window and action still listen", 0, detached)
    observed.stopped()
    assertEquals(0, detached)
    observed.stopped()
    assertEquals(1, detached)
    observed.stopped()
    assertEquals("a stray stop does nothing", 1, detached)
  }

  @Test
  fun `observing again after everything stopped attaches again`() {
    var attached = 0
    val observed = ObservedEvents({ attached++ }, {})
    observed.started()
    observed.stopped()
    observed.started()
    assertEquals(2, attached)
  }
}
