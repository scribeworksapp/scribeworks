package expo.modules.lockcard.watch

import android.content.Context
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class WatchLinkTest {
  private class Recording : WatchStatePublisher {
    val states: MutableList<WatchState> = java.util.Collections.synchronizedList(mutableListOf<WatchState>())
    override fun publish(context: Context, state: WatchState) { states += state }
  }

  private val context: Context = android.content.ContextWrapper(null)
  private val status = mapOf("phase" to "recording", "id" to "X", "elapsedMs" to 5_000L, "bookmarkCount" to 1)

  @Test
  fun `onStatus publishes the mapped state once per call`() {
    val publisher = Recording()
    val sender = WatchStateSender({ 100L }, { publisher })
    sender.onStatus(context, status)
    assertEquals(listOf(WatchState("recording", "X", 5_000, 100, 1)), publisher.states)
    sender.onStatus(context, status)
    assertEquals(2, publisher.states.size)
  }

  // Fails with max(now, last + 1) replaced by now: a flat or backwards clock repeats or lowers sentAtMs.
  @Test
  fun `sentAtMs strictly increases even when the clock stands still or goes back`() {
    val publisher = Recording()
    val times = ArrayDeque(listOf(1_000L, 1_000L, 900L, 5_000L, 4_000L))
    val sender = WatchStateSender({ times.removeFirst() }, { publisher })
    repeat(5) { sender.onStatus(context, status) }
    val sent = publisher.states.map { it.sentAtMs }
    assertEquals(listOf(1_000L, 1_001L, 1_002L, 5_000L, 5_001L), sent)
    assertTrue(sent.zipWithNext().all { (a, b) -> b > a })
  }

  @Test
  fun `a throwing publisher does not propagate and the next status still publishes`() {
    var calls = 0
    val publisher = object : WatchStatePublisher {
      override fun publish(context: Context, state: WatchState) {
        calls++
        if (calls == 1) throw IllegalStateException("Data Layer down")
      }
    }
    val sender = WatchStateSender({ 1L }, { publisher })
    sender.onStatus(context, status)
    sender.onStatus(context, status)
    assertEquals(2, calls)
  }

  @Test
  fun `WatchLink onStatus publishes the mapped state to the attached publisher`() {
    val publisher = Recording()
    val previous = WatchLink.publisher
    try {
      WatchLink.publisher = publisher
      WatchLink.attach(object : android.content.ContextWrapper(null) {
        override fun getApplicationContext(): Context = this
      })
      WatchLink.onStatus(status)
      assertEquals(1, publisher.states.size)
      val sent = publisher.states.single()
      assertEquals(WatchState("recording", "X", 5_000, sent.sentAtMs, 1), sent)
    } finally {
      WatchLink.publisher = previous
    }
  }

  // Fails if publish runs outside the sender's lock: B would publish during A's block and the order would invert.
  @Test
  fun `two threads publish strictly increasing sentAtMs in publication order`() {
    val published = java.util.Collections.synchronizedList(mutableListOf<WatchState>())
    val entered = java.util.concurrent.CountDownLatch(1)
    val release = java.util.concurrent.CountDownLatch(1)
    val first = java.util.concurrent.atomic.AtomicBoolean(true)
    val publisher = object : WatchStatePublisher {
      override fun publish(context: Context, state: WatchState) {
        if (first.getAndSet(false)) {
          entered.countDown()
          release.await(5, java.util.concurrent.TimeUnit.SECONDS)
        }
        published += state
      }
    }
    val sender = WatchStateSender({ 1_000L }, { publisher })
    val a = Thread { sender.onStatus(context, status) }.apply { isDaemon = true }
    val b = Thread { sender.onStatus(context, status) }.apply { isDaemon = true }
    a.start()
    assertTrue(entered.await(2, java.util.concurrent.TimeUnit.SECONDS))
    b.start()
    val deadline = System.nanoTime() + 2_000_000_000L
    while (System.nanoTime() < deadline && b.state != Thread.State.BLOCKED && b.state != Thread.State.WAITING) {
      Thread.sleep(5)
    }
    assertTrue("B should wait on the sender lock", b.state == Thread.State.BLOCKED || b.state == Thread.State.WAITING)
    release.countDown()
    a.join(5_000)
    b.join(5_000)
    assertFalse(a.isAlive)
    assertFalse(b.isAlive)
    val sent = synchronized(published) { published.map { it.sentAtMs } }
    assertEquals(2, sent.size)
    assertTrue(sent.zipWithNext().all { (x, y) -> y > x })
  }
}
