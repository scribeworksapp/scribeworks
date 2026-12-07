package expo.modules.lockcard

import java.util.concurrent.atomic.AtomicBoolean
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class StartHandshakeTest {
  @Test(timeout = 10_000)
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

  @Test(timeout = 10_000)
  fun `a failure in the service rejects the start with that failure`() {
    val handshake = StartHandshake()
    handshake.fail(java.io.IOException("mic busy"))
    val error = assertThrows(java.io.IOException::class.java) { handshake.await(1_000) }
    assertEquals("mic busy", error.message)
  }

  @Test(timeout = 10_000)
  fun `a service that never answers rejects the start`() {
    assertThrows(IllegalStateException::class.java) { StartHandshake().await(20) }
  }
}

class HandshakeSlotTest {
  @Test(timeout = 10_000)
  fun `a late start after a timeout finds no reservation and starts nothing`() {
    val slot = HandshakeSlot()
    val handshake = slot.open()
    assertTrue(slot.fail(IllegalStateException("timeout"), handshake))
    assertFalse(slot.isPending)
    assertFalse(slot.complete())
  }

  @Test(timeout = 10_000)
  fun `a double startFailed settles once`() {
    val slot = HandshakeSlot()
    val handshake = slot.open()
    assertTrue(slot.fail(java.io.IOException("first"), handshake))
    assertFalse(slot.fail(java.io.IOException("second"), handshake))
    val error = assertThrows(java.io.IOException::class.java) { handshake.await(100) }
    assertEquals("first", error.message)
  }

  @Test(timeout = 10_000)
  fun `a stale startFailed does not touch a newer reservation`() {
    val slot = HandshakeSlot()
    val old = slot.open()
    slot.fail(IllegalStateException("timeout"), old)
    val newer = slot.open()
    assertFalse(slot.fail(IllegalStateException("late"), old))
    assertTrue(slot.isPending)
    assertTrue(slot.complete())
    newer.await(100)
  }

  @Test(timeout = 10_000)
  fun `a discard fails the pending handshake`() {
    val slot = HandshakeSlot()
    val handshake = slot.open()
    assertTrue(slot.fail(IllegalStateException("discarded")))
    assertThrows(IllegalStateException::class.java) { handshake.await(100) }
  }
}
