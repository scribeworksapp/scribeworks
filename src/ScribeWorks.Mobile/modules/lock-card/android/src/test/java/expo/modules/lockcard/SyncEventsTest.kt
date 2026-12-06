package expo.modules.lockcard

import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class SyncEventsTest {
  private val seen = mutableListOf<Pair<String, Map<String, Any?>>>()
  private val sink = SyncEvents.Sink { name, body -> seen += name to body }

  @Before fun clean() = SyncEvents.reset()

  @After fun after() = SyncEvents.reset()

  @Test
  fun SyncEvents_QueuesUntilObserved() {
    SyncEvents.window("open", "service")
    SyncEvents.thermal(true)
    assertTrue("nothing is sent before JS observes", seen.isEmpty())
    SyncEvents.attach(sink)
    assertEquals(2, seen.size)
    SyncEvents.action("try_again")
    assertEquals("an observed event goes straight through", 3, seen.size)
  }

  @Test
  fun SyncEvents_FlushesInOrder() {
    SyncEvents.window("open", "worker")
    SyncEvents.action("use_mobile_data")
    SyncEvents.thermal(false)
    SyncEvents.window("closed", "worker", "done")
    SyncEvents.attach(sink)
    assertEquals(listOf("window", "action", "thermal", "window"), seen.map { it.first })
    assertEquals(mapOf("state" to "open", "kind" to "worker"), seen[0].second)
    assertEquals(mapOf("id" to "use_mobile_data"), seen[1].second)
    assertEquals(mapOf("hot" to false), seen[2].second)
    assertEquals(mapOf("state" to "closed", "kind" to "worker", "reason" to "done"), seen[3].second)
  }

  @Test
  fun `a flushed event is not sent twice and a detached sink queues again`() {
    SyncEvents.thermal(true)
    SyncEvents.attach(sink)
    SyncEvents.detach(sink)
    SyncEvents.thermal(false)
    assertEquals(1, seen.size)
    SyncEvents.attach(sink)
    assertEquals(listOf(true, false), seen.map { it.second["hot"] })
  }

  @Test
  fun `a stale sink cannot detach a newer one`() {
    val newer = mutableListOf<String>()
    SyncEvents.attach(sink)
    SyncEvents.attach { name, _ -> newer += name }
    SyncEvents.detach(sink)
    SyncEvents.action("try_again")
    assertEquals(listOf("action"), newer)
  }

  @Test
  fun `the queue keeps the newest events when it overflows`() {
    repeat(SyncEvents.MAX_QUEUED + 5) { SyncEvents.thermal(it % 2 == 0) }
    SyncEvents.window("open", "service")
    SyncEvents.attach(sink)
    assertEquals(SyncEvents.MAX_QUEUED, seen.size)
    assertEquals("window", seen.last().first)
  }
}
