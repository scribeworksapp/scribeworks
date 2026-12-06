package expo.modules.lockcard

import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class WindowsTest {
  private val seen = mutableListOf<Map<String, Any?>>()

  @Before
  fun clean() {
    Windows.reset()
    SyncEvents.reset()
    SyncEvents.attach { _, body -> seen += body }
  }

  @After
  fun after() {
    Windows.reset()
    SyncEvents.reset()
  }

  @Test
  fun Windows_OneOpenAtATime() {
    assertTrue(Windows.openService())
    assertFalse("a second service window is refused", Windows.openService())
    assertNull("a worker cannot open beside a service window", Windows.openWorker())
    assertEquals(Windows.Kind.SERVICE, Windows.openKind)
    assertEquals(Windows.Kind.SERVICE, Windows.release("done"))
    assertNotNull("after release a worker may open", Windows.openWorker())
    assertFalse("a service cannot open beside a worker window", Windows.openService())
    assertEquals(listOf("open", "closed", "open"), seen.map { it["state"] })
  }

  @Test
  fun Windows_ReleaseFreesWorkerLatch() {
    val latch = Windows.openWorker()!!
    val returned = AtomicBoolean(false)
    val worker = Thread {
      latch.await()
      returned.set(true)
    }
    worker.start()
    Thread.sleep(50)
    assertFalse("the worker waits while the window is open", returned.get())
    assertEquals(Windows.Kind.WORKER, Windows.release("stopped"))
    worker.join(5_000)
    assertTrue(returned.get())
    assertTrue(latch.await(1, TimeUnit.SECONDS))
  }

  @Test
  fun `release with no window open sends nothing and a duplicate release closes once`() {
    assertNull(Windows.release("done"))
    assertTrue(seen.isEmpty())
    Windows.openService()
    Windows.release("done")
    assertNull(Windows.release("done"))
    assertEquals(listOf("open", "closed"), seen.map { it["state"] })
    assertEquals("done", seen.last()["reason"])
    assertFalse(Windows.isOpen)
  }
}
