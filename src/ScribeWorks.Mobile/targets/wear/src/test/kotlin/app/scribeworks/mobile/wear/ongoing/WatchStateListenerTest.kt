package app.scribeworks.mobile.wear.ongoing

import app.scribeworks.mobile.wear.WatchProtocol
import app.scribeworks.mobile.wear.WatchState
import org.junit.Assert.assertEquals
import org.junit.Test

class WatchStateListenerTest {
  private class FakeStore(var last: WatchState? = null) : LastStateStore {
    override fun load() = last

    override fun save(state: WatchState) {
      last = state
    }
  }

  private class Rig(var canPost: Boolean = true, val store: FakeStore = FakeStore()) {
    val events = mutableListOf<String>()
    val handler =
      WatchStateHandler(
        store,
        object : OngoingPort {
          override fun show(state: WatchState) {
            events += "show:${state.phase}"
          }

          override fun hide() {
            events += "hide"
          }
        },
        canPost = { canPost },
        onPostDenied = { events += "denied" },
        requestTileUpdate = { events += "tile" },
      )

    fun send(state: WatchState) = handler.handle(WatchProtocol.encodeState(state))
  }

  private fun state(phase: String, sentAtMs: Long) = WatchState(phase, "r1", 5_000, sentAtMs, 0)

  @Test
  fun recordingItemShowsAndUpdatesTile() {
    val rig = Rig()
    rig.send(state("recording", 1_000))
    assertEquals(listOf("show:recording", "tile"), rig.events)
  }

  @Test
  fun idleItemHidesAndUpdatesTile() {
    val rig = Rig()
    rig.send(state("recording", 1_000))
    rig.events.clear()
    rig.send(state("idle", 2_000))
    assertEquals(listOf("hide", "tile"), rig.events)
  }

  @Test
  fun undecodableItemDoesNothing() {
    val rig = Rig()
    rig.send(state("recording", 1_000))
    rig.events.clear()
    rig.handler.handle("not json".toByteArray())
    rig.handler.handle(null)
    assertEquals(emptyList<String>(), rig.events)
  }

  @Test
  fun delayedOlderRecordingAfterIdleStaysHidden() {
    // Fails without StateOrder: the old recording item would show the activity again.
    val rig = Rig()
    rig.send(state("idle", 2_000))
    rig.events.clear()
    rig.send(state("recording", 1_000))
    assertEquals("a late older state must not show the activity", emptyList<String>(), rig.events)
    assertEquals("idle", rig.store.last?.phase)
  }

  @Test
  fun orderingHoldsAcrossHandlerInstancesSharingOneStore() {
    val store = FakeStore()
    Rig(store = store).send(state("idle", 2_000))
    val restarted = Rig(store = store)
    restarted.send(state("recording", 1_000))
    assertEquals(emptyList<String>(), restarted.events)
  }

  @Test
  fun deniedNotificationsPostNothingButTileStillUpdates() {
    val rig = Rig(canPost = false)
    rig.send(state("recording", 1_000))
    assertEquals(listOf("denied", "tile"), rig.events)
  }
}
