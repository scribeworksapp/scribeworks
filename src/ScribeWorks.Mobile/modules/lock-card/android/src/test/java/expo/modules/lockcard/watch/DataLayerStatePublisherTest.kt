package expo.modules.lockcard.watch

import android.content.Context
import android.content.ContextWrapper
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Test

class DataLayerStatePublisherTest {
  private class Put(val path: String, val bytes: ByteArray)

  private val context: Context = ContextWrapper(null)

  // Fails if the publisher writes to another path or encodes a different state: path and decoded state are compared.
  @Test
  fun `recording, paused and idle each write one item at the state path that decodes to the state`() {
    val puts = mutableListOf<Put>()
    val publisher = DataLayerStatePublisher(DataItemWriter { _, path, bytes -> puts += Put(path, bytes) })
    val states = listOf(
      WatchState("recording", "R1", 4_000, 100, 1),
      WatchState("paused", "R1", 9_000, 200, 2),
      WatchState("idle", "", 0, 300, 0),
    )
    states.forEach { publisher.publish(context, it) }
    assertEquals(3, puts.size)
    puts.forEachIndexed { i, put ->
      assertEquals("/scribeworks/recorder/state", put.path)
      val decoded = WatchProtocol.decodeState(put.bytes)
      assertNotNull(decoded)
      assertEquals(states[i], decoded)
    }
  }

  @Test
  fun `a writer failure is logged and not thrown`() {
    var calls = 0
    val publisher = DataLayerStatePublisher(DataItemWriter { _, _, _ ->
      calls++
      throw IllegalStateException("Data Layer down")
    })
    publisher.publish(context, WatchState("idle", "", 0, 1, 0))
    assertEquals(1, calls)
  }
}
