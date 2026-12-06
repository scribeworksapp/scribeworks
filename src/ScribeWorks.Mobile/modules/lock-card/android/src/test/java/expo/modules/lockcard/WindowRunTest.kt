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

  @Test(timeout = 10_000)
  fun SyncWindowWorker_ServiceOpenReturnsAtOnce() {
    assertTrue(Windows.openService())
    var started = false
    val outcome = WindowRun().run(60_000) { _, _ -> started = true }
    assertEquals(WindowRunOutcome.ALREADY_OPEN, outcome)
    assertFalse("must not start the task", started)
    assertEquals(Windows.Kind.SERVICE, Windows.openKind)
    assertEquals("only the service open event", 1, events().size)
  }

  @Test(timeout = 10_000)
  fun SyncWindowWorker_EndReleases() {
    val (thread, result) = inThread { WindowRun().run(60_000) { _, _ -> } }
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

  @Test(timeout = 10_000)
  fun SyncWindowWorker_TaskFinishClosesAsDone() {
    val outcome = WindowRun().run(2_000) { finish, _ -> finish() }
    assertEquals(WindowRunOutcome.CLOSED, outcome)
    assertFalse(Windows.isOpen)
    assertEquals("done", events().last()["reason"])
  }

  @Test(timeout = 10_000)
  fun SyncWindowWorker_LimitCloses() {
    val outcome = WindowRun().run(50) { _, _ -> }
    assertEquals(WindowRunOutcome.CLOSED, outcome)
    assertFalse("the window is closed at the limit", Windows.isOpen)
    assertEquals(listOf("open", "closed"), events().map { it["state"] })
    assertEquals("limit", events().last()["reason"])
  }

  @Test(timeout = 10_000)
  fun SyncWindowWorker_CancelClosesAsLimit() {
    val thrown = AtomicReference<Throwable>()
    val thread = Thread { thrown.set(runCatching { WindowRun().run(60_000) { _, _ -> } }.exceptionOrNull()) }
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

  @Test(timeout = 10_000)
  fun SyncWindowWorker_StartFailureClosesAsLimit() {
    val thrown = runCatching { WindowRun().run(60_000) { _, _ -> throw IllegalStateException("no host") } }.exceptionOrNull()
    assertTrue(thrown is IllegalStateException)
    assertFalse(Windows.isOpen)
    assertEquals("limit", events().last()["reason"])
  }

  @Test(timeout = 10_000)
  fun SyncWindowWorker_LateFinishDoesNotCloseANewerWindow() {
    var lateFinish: () -> Unit = {}
    WindowRun().run(20) { finish, _ -> lateFinish = finish } // closes at the limit
    assertTrue(Windows.openService())
    lateFinish()
    assertEquals("the service window is untouched", Windows.Kind.SERVICE, Windows.openKind)
    assertEquals(listOf("open", "closed", "open"), events().map { it["state"] })
  }

  @Test(timeout = 10_000)
  fun SyncWindowWorker_DuplicateFinishClosesOnce() {
    WindowRun().run(2_000) { finish, _ -> finish(); finish() }
    assertEquals(listOf("open", "closed"), events().map { it["state"] })
    assertEquals("done", events().last()["reason"])
  }

  @Test(timeout = 10_000)
  fun SyncWindowWorker_StaleReleaseDoesNotCloseAServiceWindowThatJustOpened() {
    // The window ends from JS and a service window opens in the gap before this run's timeout fires.
    WindowRun().run(20) { _, _ -> Windows.release("done"); assertTrue(Windows.openService()) }
    assertEquals("the service window is untouched", Windows.Kind.SERVICE, Windows.openKind)
    assertEquals(listOf("open", "closed", "open"), events().map { it["state"] })
  }

  @Test(timeout = 10_000)
  fun SyncWindowWorker_TimeoutRacingAServiceOpenNeverEndsTheServiceWindow() {
    // The gap itself: the run's release is called after JS ended the worker window and a service window opened.
    val run = WindowRun(release = { latch, reason ->
      Windows.release("done") // JS end lands first
      assertTrue(Windows.openService()) // a service window opens
      Windows.releaseWorker(latch, reason) // then this run's stale timeout
    })
    run.run(20) { _, _ -> }
    assertEquals(Windows.Kind.SERVICE, Windows.openKind)
    assertEquals(listOf("open", "closed", "open"), events().map { it["state"] })
  }

  // The real thread hop: a looper thread runs posted bodies, like the UI thread does.
  private class FakeLooper {
    val uncaught = AtomicReference<Throwable>()
    private val thread = java.util.concurrent.Executors.newSingleThreadExecutor { r ->
      Thread(r, "fake-main").also { it.setUncaughtExceptionHandler { _, e -> uncaught.set(e) } }
    }

    fun post(r: Runnable) {
      thread.execute(r)
    }

    fun stop() {
      thread.shutdown()
      thread.awaitTermination(5, TimeUnit.SECONDS)
    }
  }

  @Test(timeout = 10_000)
  fun SyncWindowWorker_StartFailureOnTheMainThreadClosesAsLimit() {
    val looper = FakeLooper()
    try {
      val outcome = WindowRun().run(60_000) { _, fail ->
        postGuarded(looper::post, fail) { throw IllegalStateException("ReactHost is not initialized") }
      }
      assertEquals(WindowRunOutcome.CLOSED, outcome)
      assertFalse(Windows.isOpen)
      assertEquals("limit", events().last()["reason"])
      assertEquals(listOf("open", "closed"), events().map { it["state"] })
    } finally {
      looper.stop()
    }
    assertEquals("nothing reached the main thread's uncaught handler", null, looper.uncaught.get())
  }

  @Test(timeout = 10_000)
  fun SyncWindowWorker_StartThatSucceedsOnTheMainThreadStaysOpenUntilFinish() {
    val looper = FakeLooper()
    try {
      val (thread, result) = inThread {
        WindowRun().run(60_000) { finish, fail -> postGuarded(looper::post, fail) { Thread.sleep(50); finish() } }
      }
      thread.join(5_000)
      assertEquals(WindowRunOutcome.CLOSED, result.get())
      assertEquals("done", events().last()["reason"])
    } finally {
      looper.stop()
    }
  }
}
