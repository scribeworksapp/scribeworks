package expo.modules.lockcard

import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class WindowRunTest {
  private val seen = mutableListOf<Map<String, Any?>>()

  @Before
  fun clean() {
    Windows.reset()
    SyncEvents.reset()
    SyncEvents.attach { _, body -> synchronized(seen) { seen += body } }
  }

  @After
  fun after() {
    Windows.reset()
    SyncEvents.reset()
  }

  private fun events(): List<Map<String, Any?>> = synchronized(seen) { seen.toList() }

  private fun inThread(block: () -> WindowRunOutcome): Pair<Thread, AtomicReference<WindowRunOutcome>> {
    val result = AtomicReference<WindowRunOutcome>()
    val thread = Thread { result.set(block()) }
    thread.start()
    return thread to result
  }

  private fun waitForOpen() {
    val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5)
    while (!Windows.isOpen && System.nanoTime() < deadline) Thread.yield()
    assertTrue(Windows.isOpen)
  }

  @Test
  fun SyncWindowWorker_ServiceOpenReturnsAtOnce() {
    assertTrue(Windows.openService())
    var started = false
    val outcome = WindowRun().run(60_000) { started = true }
    assertEquals(WindowRunOutcome.ALREADY_OPEN, outcome)
    assertFalse("must not start the task", started)
    assertEquals(Windows.Kind.SERVICE, Windows.openKind)
    assertEquals("only the service open event", 1, events().size)
  }

  @Test
  fun SyncWindowWorker_EndReleases() {
    val (thread, result) = inThread { WindowRun().run(60_000) { } }
    waitForOpen()
    assertEquals(Windows.Kind.WORKER, Windows.openKind)
    assertTrue(thread.isAlive)
    assertEquals("run has not returned", null, result.get())
    Windows.release("done") // JS `end`
    thread.join(5_000)
    assertFalse("run returns when JS ends the window", thread.isAlive)
    assertEquals(WindowRunOutcome.CLOSED, result.get())
    assertEquals(listOf("open", "closed"), events().map { it["state"] })
    assertEquals("done", events().last()["reason"])
  }

  @Test
  fun SyncWindowWorker_TaskFinishClosesAsDone() {
    val outcome = WindowRun().run(2_000) { finish -> finish() }
    assertEquals(WindowRunOutcome.CLOSED, outcome)
    assertFalse(Windows.isOpen)
    assertEquals("done", events().last()["reason"])
  }

  @Test
  fun SyncWindowWorker_LimitCloses() {
    val outcome = WindowRun().run(50) { }
    assertEquals(WindowRunOutcome.CLOSED, outcome)
    assertFalse("the window is closed at the limit", Windows.isOpen)
    assertEquals(listOf("open", "closed"), events().map { it["state"] })
    assertEquals("limit", events().last()["reason"])
  }

  @Test
  fun SyncWindowWorker_CancelClosesAsLimit() {
    val thrown = AtomicReference<Throwable>()
    val thread = Thread { thrown.set(runCatching { WindowRun().run(60_000) { } }.exceptionOrNull()) }
    thread.start()
    waitForOpen()
    thread.interrupt() // what runInterruptible does when WorkManager cancels the worker
    thread.join(5_000)
    assertFalse(thread.isAlive)
    assertTrue(thrown.get() is InterruptedException)
    assertFalse(Windows.isOpen)
    assertEquals("limit", events().last()["reason"])
    assertEquals("one closed event", 2, events().size)
  }

  @Test
  fun SyncWindowWorker_StartFailureClosesAsLimit() {
    val thrown = runCatching { WindowRun().run(60_000) { throw IllegalStateException("no host") } }.exceptionOrNull()
    assertTrue(thrown is IllegalStateException)
    assertFalse(Windows.isOpen)
    assertEquals("limit", events().last()["reason"])
  }

  @Test
  fun SyncWindowWorker_LateFinishDoesNotCloseANewerWindow() {
    var lateFinish: () -> Unit = {}
    WindowRun().run(20) { finish -> lateFinish = finish } // closes at the limit
    assertTrue(Windows.openService())
    lateFinish()
    assertEquals("the service window is untouched", Windows.Kind.SERVICE, Windows.openKind)
    assertEquals(listOf("open", "closed", "open"), events().map { it["state"] })
  }

  @Test
  fun SyncWindowWorker_DuplicateFinishClosesOnce() {
    WindowRun().run(60_000) { finish -> finish(); finish() }
    assertEquals(2, events().size)
  }
}
