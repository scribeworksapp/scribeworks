package expo.modules.lockcard

import java.util.concurrent.atomic.AtomicBoolean
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class StartHandshakeTest {
  @Test
  fun `start settles only after the service reports it is recording`() {
    val handshake = StartHandshake()
    val settled = AtomicBoolean(false)
    val waiter = Thread {
      handshake.await(5_000)
      settled.set(true)
    }
    waiter.start()
    Thread.sleep(50)
    assertFalse(settled.get())
    handshake.complete()
    waiter.join(5_000)
    assertTrue(settled.get())
  }

  @Test
  fun `a failure in the service rejects the start with that failure`() {
    val handshake = StartHandshake()
    handshake.fail(java.io.IOException("mic busy"))
    val error = assertThrows(java.io.IOException::class.java) { handshake.await(1_000) }
    assertEquals("mic busy", error.message)
  }

  @Test
  fun `a service that never answers rejects the start`() {
    assertThrows(IllegalStateException::class.java) { StartHandshake().await(20) }
  }
}
