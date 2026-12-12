package expo.modules.lockcard

import java.io.IOException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

private class FakeService(private val calls: MutableList<String>) : HeldWindow {
  override fun detachForeground() { calls += "detach" }
  override fun removeForeground() { calls += "remove" }
  override fun stop() { calls += "stop" }
  override fun releaseWakeLock() { calls += "release" }
}

private class FakeCards(private val calls: MutableList<String>) : CardSink {
  override fun update(card: CardView) { calls += "update:${card.text}:${if (card.ongoing) "ongoing" else "swipeable"}" }
  override fun post(card: CardView, lingerMs: Long) { calls += "post:${card.title}:$lingerMs" }
  override fun cancel() { calls += "cancel" }
}

class ServiceWindowControllerTest {
  private val calls = mutableListOf<String>()
  private val events = mutableListOf<Map<String, Any?>>()
  private val service = FakeService(calls)
  private val card = CardView("Transcribing", "1 of 2", 0.5, true, null, null)

  private fun controller(timeoutMs: Long = 2_000, starter: ServiceStarter = ServiceStarter {}) =
    ServiceWindowController(FakeCards(calls), starter, { _, _ -> }, timeoutMs)

  /** The service side of a start, as LockedSyncService.onStartCommand drives it. */
  private fun ServiceWindowController.startService(kind: StartKind, who: HeldWindow = service): Admission {
    val admission = admit(kind)
    if (admission is Admission.Open) opened(who, kind, admission.card)
    return admission
  }

  @Before
  fun clean() {
    Windows.reset()
    SyncEvents.reset()
    SyncEvents.attach { _, body -> events += body }
  }

  @After
  fun after() {
    Windows.reset()
    SyncEvents.reset()
  }

  private fun states() = events.map { "${it["state"]}:${it["kind"]}${it["reason"]?.let { r -> ":$r" } ?: ""}" }

  @Test(timeout = 10_000)
  fun ServiceWindow_BeginRefusedResolvesFalse() {
    var refuse = true
    lateinit var c: ServiceWindowController
    c = controller(starter = {
      if (refuse) throw IllegalStateException("ForegroundServiceStartNotAllowedException")
      c.startService(StartKind.BEGIN)
    })
    assertFalse(c.begin(card))
    assertTrue("no window opened", events.isEmpty())
    // The slot is free again: a later begin is not stuck behind the refusal.
    refuse = false
    assertTrue(c.begin(card))
    assertEquals(listOf("open:service"), states())
  }

  @Test(timeout = 10_000)
  fun `begin settles only after the service reports the window open`() {
    val started = CountDownLatch(1)
    val c = controller(timeoutMs = 5_000, starter = { started.countDown() })
    val result = AtomicReference<Boolean>()
    val begin = Thread { result.set(c.begin(card)) }
    begin.start()
    assertTrue(started.await(2, TimeUnit.SECONDS))
    Thread.sleep(50)
    assertNull("startForegroundService returning is not an answer", result.get())
    assertEquals(Admission.Open(card), c.startService(StartKind.BEGIN))
    begin.join(5_000)
    assertEquals(true, result.get())
    assertEquals(listOf("open:service"), states())
  }

  @Test(timeout = 10_000)
  fun `a service that never answers resolves false and a late start is refused`() {
    val c = controller(timeoutMs = 30)
    assertFalse(c.begin(card))
    // The 5 s deadline passed and the service shows up late: it must answer startForeground and then stop, opening nothing.
    assertEquals(Admission.Refuse("late start: begin already gave up"), c.admit(StartKind.BEGIN))
    assertTrue(events.isEmpty())
    assertFalse(Windows.isOpen)
  }

  @Test(timeout = 10_000)
  fun `startForeground failing in the service fails the waiting begin`() {
    val holder = AtomicReference<ServiceWindowController>()
    val c = ServiceWindowController(
      FakeCards(calls),
      {
        val admission = holder.get().admit(StartKind.BEGIN)
        assertTrue(admission is Admission.Open)
        holder.get().startFailed(StartKind.BEGIN, IOException("not allowed"))
      },
      { _, _ -> },
      30_000,
    )
    holder.set(c)
    val began = System.nanoTime()
    assertFalse(c.begin(card))
    assertTrue("the service's failure settled it, not the 30 s timeout", System.nanoTime() - began < 5_000_000_000L)
    assertFalse(Windows.isOpen)
  }

  @Test(timeout = 10_000)
  fun `a duplicate CONTINUE_AFTER_STOP opens no second window and starts no second task`() {
    val c = controller()
    assertEquals(Admission.Open(CardView.SAVING), c.startService(StartKind.CONTINUE))
    val again = c.admit(StartKind.CONTINUE)
    assertTrue("answered startForeground, nothing more", again is Admission.Duplicate)
    assertEquals(listOf("open:service"), states())
  }

  @Test(timeout = 10_000)
  fun `a CONTINUE_AFTER_STOP while a worker window is open is refused`() {
    Windows.openWorker()
    val c = controller()
    assertTrue(c.admit(StartKind.CONTINUE) is Admission.Refuse)
    assertEquals(Windows.Kind.WORKER, Windows.openKind)
  }

  @Test(timeout = 10_000)
  fun LockedSyncService_ContinueAfterStopShowsSaving() {
    val c = controller()
    val admission = c.startService(StartKind.CONTINUE)
    assertEquals(Admission.Open(CardView.SAVING), admission)
    assertEquals("Saving…", CardView.SAVING.text)
    // The first update replaces it.
    c.update(card)
    assertEquals(listOf("update:1 of 2:ongoing"), calls)
  }

  @Test(timeout = 10_000)
  fun `an unknown intent is refused`() {
    assertEquals(Admission.Refuse("unknown start"), controller().admit(StartKind.fromAction(null)))
  }

  @Test(timeout = 10_000)
  fun ServiceWindow_EndWithCardDetachesOnce() {
    val c = controller()
    c.startService(StartKind.CONTINUE)
    c.end(CardView("Synced", "Goes away in a minute.", null, false, null, null), 60_000)
    c.end(CardView("Synced", "Goes away in a minute.", null, false, null, null), 60_000)
    assertEquals("detached once, then posted, then stopped", listOf("detach", "post:Synced:60000", "stop", "release", "post:Synced:60000"), calls)
    assertEquals("closed once", listOf("open:service", "closed:service:done"), states())
  }

  @Test(timeout = 10_000)
  fun `end with no card removes it with the service, never detaches first`() {
    val c = controller()
    c.startService(StartKind.CONTINUE)
    c.end(null, 0)
    assertEquals(listOf("remove", "cancel", "stop", "release"), calls)
  }

  @Test(timeout = 10_000)
  fun ServiceWindow_EndWithoutServicePostsOnly() {
    val c = controller()
    c.end(card, 0)
    assertEquals(listOf("post:Transcribing:0"), calls)
    assertTrue("no event", events.isEmpty())
    // After onTimeout the service is gone too: post only, still no second closed.
    c.startService(StartKind.CONTINUE)
    c.onTimeout(service)
    calls.clear()
    c.end(card, 0)
    assertEquals(listOf("post:Transcribing:0"), calls)
    assertEquals(listOf("open:service", "closed:service:budget"), states())
  }

  @Test(timeout = 10_000)
  fun `end without a service frees a worker window`() {
    val latch = Windows.openWorker()!!
    controller().end(null, 0)
    assertTrue(latch.await(1, TimeUnit.SECONDS))
    assertEquals(listOf("open:worker", "closed:worker:done"), states())
  }

  @Test(timeout = 10_000)
  fun LockedSyncService_TimeoutEmitsBudget() {
    val c = controller()
    c.startService(StartKind.CONTINUE)
    c.onTimeout(service)
    c.onTimeout(service)
    assertEquals(listOf("detach", "stop", "release"), calls)
    assertEquals(listOf("open:service", "closed:service:budget"), states())
    assertFalse(Windows.isOpen)
  }

  @Test(timeout = 10_000)
  fun `a service destroyed without end closes the window as stopped, once`() {
    val c = controller()
    c.startService(StartKind.CONTINUE)
    c.onDestroy(service)
    c.onDestroy(service)
    assertEquals(listOf("open:service", "closed:service:stopped"), states())
    assertEquals(listOf("release"), calls)
  }

  @Test(timeout = 10_000)
  fun `a destroy after end sends nothing more`() {
    val c = controller()
    c.startService(StartKind.CONTINUE)
    c.end(null, 0)
    c.onDestroy(service)
    assertEquals(listOf("open:service", "closed:service:done"), states())
  }

  @Test(timeout = 10_000)
  fun `update after the window closed does not repost`() {
    val c = controller()
    c.update(card)
    assertTrue(calls.isEmpty())
  }

  @Test(timeout = 10_000)
  fun `begin is refused while a window is open`() {
    Windows.openWorker()
    assertFalse(controller().begin(card))
    assertEquals(listOf("open:worker"), states())
  }

  @Test(timeout = 10_000)
  fun `update during a worker window posts the card, swipeable, on the same sink`() {
    Windows.openWorker()
    val c = controller()
    c.update(card)
    assertEquals("a worker window posts no card of its own, so JS's update must reach the notification", listOf("update:1 of 2:swipeable"), calls)
  }

  @Test(timeout = 10_000)
  fun `update with no window open posts nothing`() {
    controller().update(card)
    assertTrue(calls.isEmpty())
  }

  @Test(timeout = 10_000)
  fun `a start refused during a worker window keeps the card JS last posted`() {
    Windows.openWorker()
    val c = controller()
    c.update(card)
    for (kind in listOf(StartKind.RESUME, StartKind.CONTINUE)) {
      val refused = c.admit(kind)
      assertTrue(refused is Admission.Refuse)
      assertEquals("the service answers startForeground with this card and detaches, not removes", card.copy(ongoing = false), (refused as Admission.Refuse).keep)
    }
    assertEquals(Windows.Kind.WORKER, Windows.openKind)
  }

  @Test(timeout = 10_000)
  fun `a refused start during a worker window before JS's first update keeps a swipeable Saving card`() {
    Windows.openWorker()
    assertEquals(Admission.Refuse("another window is open", CardView.SAVING), controller().admit(StartKind.RESUME))
  }

  @Test(timeout = 10_000)
  fun `a refused start with another service window open keeps nothing`() {
    Windows.openService()
    assertEquals(Admission.Refuse("another window is open", null), controller().admit(StartKind.RESUME))
  }

  @Test(timeout = 10_000)
  fun `end with no service held does not close a service window another path opened`() {
    assertTrue(Windows.openService())
    controller().end(null, 0)
    assertEquals(Windows.Kind.SERVICE, Windows.openKind)
  }

  @Test(timeout = 10_000)
  fun `the card remembered from one window is not kept by the next`() {
    val c = controller()
    c.startService(StartKind.CONTINUE)
    c.update(card)
    c.end(null, 0)
    Windows.openWorker()
    // The old window's card is forgotten: only the generic one is kept, never `card`.
    assertEquals(Admission.Refuse("another window is open", CardView.SAVING), c.admit(StartKind.RESUME))
  }
}
