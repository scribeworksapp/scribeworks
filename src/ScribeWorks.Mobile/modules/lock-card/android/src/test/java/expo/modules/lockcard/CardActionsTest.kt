package expo.modules.lockcard

import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class CardActionsTest {
  private val seen = mutableListOf<Pair<String, Map<String, Any?>>>()
  private val logged = mutableListOf<String>()

  @Before
  fun clean() {
    SyncEvents.reset()
    SyncEvents.attach { name, body -> seen += name to body }
  }

  @After
  fun after() = SyncEvents.reset()

  @Test
  fun CardActionReceiver_EmitsAction() {
    var started = 0
    CardActions.handle("use_mobile_data", { started++ }, { m, _ -> logged += m })
    assertEquals(1, started)
    assertEquals(listOf("action" to mapOf<String, Any?>("id" to "use_mobile_data")), seen)
  }

  @Test
  fun `a refused start is logged and the action is still emitted`() {
    CardActions.handle("try_again", { throw IllegalStateException("background start not allowed") }, { m, _ -> logged += m })
    assertEquals(1, logged.size)
    assertEquals(listOf("action" to mapOf<String, Any?>("id" to "try_again")), seen)
  }

  @Test
  fun `an intent without an id emits nothing`() {
    CardActions.handle(null, {}, { _, _ -> })
    assertTrue(seen.isEmpty())
  }
}
