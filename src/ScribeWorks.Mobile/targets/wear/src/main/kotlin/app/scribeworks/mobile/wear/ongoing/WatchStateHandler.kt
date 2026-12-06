package app.scribeworks.mobile.wear.ongoing

import app.scribeworks.mobile.wear.StateOrder
import app.scribeworks.mobile.wear.WatchProtocol
import app.scribeworks.mobile.wear.WatchState

/** The last state the listener applied, kept across process deaths so a late older state can't win after a restart. */
interface LastStateStore {
  fun load(): WatchState?

  fun save(state: WatchState)
}

interface OngoingPort {
  fun show(state: WatchState)

  fun hide()
}

/**
 * Applies each state item the phone publishes while the app isn't open: ordering by StateOrder, the ongoing activity,
 * then the Tile. Pure, so it runs in JVM tests; the service wires the real parts.
 */
class WatchStateHandler(
  private val store: LastStateStore,
  private val ongoing: OngoingPort,
  private val canPost: () -> Boolean,
  private val onPostDenied: () -> Unit,
  private val requestTileUpdate: () -> Unit,
) {
  /** [bytes] are the raw C1 bytes of the item. Undecodable bytes change nothing. */
  fun handle(bytes: ByteArray?) {
    val incoming = bytes?.let(WatchProtocol::decodeState) ?: return
    synchronized(lock) {
      val last = store.load()
      val applied = StateOrder.apply(last, incoming)
      if (last != null && applied === last) return
      store.save(applied)
      if (applied.phase == "idle") {
        ongoing.hide()
      } else if (canPost()) {
        ongoing.show(applied)
      } else {
        onPostDenied()
      }
      requestTileUpdate()
    }
  }

  private companion object {
    // One listener may run per item; the load, apply and save must not interleave.
    val lock = Any()
  }
}
