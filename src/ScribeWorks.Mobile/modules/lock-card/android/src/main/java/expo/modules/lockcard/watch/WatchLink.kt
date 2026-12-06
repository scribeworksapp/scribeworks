package expo.modules.lockcard.watch

import android.content.Context
import android.util.Log

/** Sends a C1 state to the watches. */
interface WatchStatePublisher {
  fun publish(context: Context, state: WatchState)
}

/** Publishes nothing. */
object NoopWatchStatePublisher : WatchStatePublisher {
  // TODO: the Data Layer publisher replaces this.
  override fun publish(context: Context, state: WatchState) = Unit
}

/**
 * Turns each recorder status into a C1 state with a strictly increasing `sentAtMs` (`max(now, last + 1)`) and hands it
 * to the publisher. Never throws into the recorder.
 */
class WatchStateSender(
  private val clock: () -> Long,
  private val publisher: () -> WatchStatePublisher,
) {
  private var lastSentAtMs = Long.MIN_VALUE

  fun onStatus(context: Context, status: Map<String, Any?>) {
    try {
      // Assign and publish in one block, so a newer state is never overwritten by an older one (publish only enqueues).
      synchronized(this) {
        val sentAtMs = maxOf(clock(), lastSentAtMs + 1)
        lastSentAtMs = sentAtMs
        publisher().publish(context, WatchState.fromStatus(status, sentAtMs))
      }
    } catch (e: Exception) {
      Log.w("WatchLink", "Could not publish the watch state", e)
    }
  }
}

/** The phone's side of the watch protocol (C3). */
object WatchLink {
  @Volatile var publisher: WatchStatePublisher = NoopWatchStatePublisher
  val gate = CommandGate()

  @Volatile private var appContext: Context? = null
  private val sender = WatchStateSender({ System.currentTimeMillis() }, { publisher })

  /** The recorder service calls this on create, so a status emitted with no JS listener still publishes. */
  fun attach(context: Context) {
    appContext = context.applicationContext
  }

  /** Called by the recorder at every status it emits, from whichever thread emits it. */
  fun onStatus(status: Map<String, Any?>) {
    val context = appContext ?: return
    sender.onStatus(context, status)
  }
}
