package expo.modules.lockcard.watch

import android.content.Context
import android.content.ContextWrapper
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class PublishOrderTest {
  private val context: Context = ContextWrapper(null)
  private val status = mapOf("phase" to "recording", "id" to "X", "elapsedMs" to 5_000L, "bookmarkCount" to 1)

  // Fails with the sender's max(now, last + 1) replaced by now: the clock stands still, so sentAtMs would repeat.
  @Test
  fun `two statuses in a row write two items whose sentAtMs strictly increase`() {
    val writes = mutableListOf<ByteArray>()
    val publisher = DataLayerStatePublisher(DataItemWriter { _, _, bytes -> writes += bytes })
    val sender = WatchStateSender({ 1_000L }, { publisher })
    sender.onStatus(context, status)
    sender.onStatus(context, status)
    assertEquals(2, writes.size)
    val sent = writes.map { WatchProtocol.decodeState(it)!!.sentAtMs }
    assertEquals(listOf(1_000L, 1_001L), sent)
    assertTrue(sent[1] > sent[0])
  }

  @Test
  fun `a stop status reaches the writer as the idle state`() {
    val writes = mutableListOf<ByteArray>()
    val publisher = DataLayerStatePublisher(DataItemWriter { _, _, bytes -> writes += bytes })
    val sender = WatchStateSender({ 1_000L }, { publisher })
    sender.onStatus(context, mapOf("phase" to "idle"))
    assertEquals("idle", WatchProtocol.decodeState(writes.single())!!.phase)
  }
}
