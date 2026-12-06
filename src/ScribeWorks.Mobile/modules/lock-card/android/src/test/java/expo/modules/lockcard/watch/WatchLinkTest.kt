package expo.modules.lockcard.watch

import android.content.Context
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class WatchLinkTest {
  private class Recording : WatchStatePublisher {
    val states = mutableListOf<WatchState>()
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

  @Test
  fun `two threads publish strictly increasing sentAtMs in publication order`() {
    val publisher = Recording()
    val sender = WatchStateSender({ 1_000L }, { publisher })
    val threads = List(2) { Thread { repeat(200) { sender.onStatus(context, status) } } }
    threads.forEach { it.start() }
    threads.forEach { it.join() }
    val sent = synchronized(publisher) { publisher.states.map { it.sentAtMs } }
    assertEquals(400, sent.size)
    assertTrue(sent.zipWithNext().all { (a, b) -> b > a })
  }
}
