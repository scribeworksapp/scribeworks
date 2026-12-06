package expo.modules.lockcard

import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** What a worker window needs before WorkManager runs it. Pure data, so the mapping from a reason is testable on the JVM. */
data class WindowConstraintSpec(val network: Network, val requiresCharging: Boolean, val delayMs: Long) {
  enum class Network { UNMETERED, CONNECTED }

  companion object {
    /** The four reasons of C1's `schedule`. Anything else is a bug in the caller and is refused. */
    fun forReason(reason: String, delayMs: Long): WindowConstraintSpec = when (reason) {
      "wifi" -> WindowConstraintSpec(Network.UNMETERED, false, 0)
      "network" -> WindowConstraintSpec(Network.CONNECTED, false, 0)
      "charging" -> WindowConstraintSpec(Network.CONNECTED, true, 0)
      "later" -> WindowConstraintSpec(Network.CONNECTED, false, delayMs.coerceAtLeast(0))
      else -> throw IllegalArgumentException("Unknown schedule reason: $reason")
    }
  }
}

/** The result of one [WindowRun.run]. */
enum class WindowRunOutcome { ALREADY_OPEN, CLOSED }

/**
 * One worker window, from open to close. The worker thread calls [run]; it blocks on the latch that [Windows] hands out.
 * The latch is counted down by whoever closes the window: JS `end` (through [Windows.release]), the headless task
 * finishing (`finish`, passed to `start`), the timeout, or [cancel] when WorkManager stops the worker. Every close this
 * class causes is a [Windows.release], so JS sees exactly one `closed` event whatever wins.
 *
 * Nothing here is Android: `start` is the only link to React Native.
 */
class WindowRun(
  private val open: () -> CountDownLatch? = Windows::openWorker,
  private val release: (String) -> Unit = { Windows.release(it) },
) {
  private val lock = Any()
  private var latch: CountDownLatch? = null

  /**
   * Opens a worker window and holds it. Returns [WindowRunOutcome.ALREADY_OPEN] at once when any window is open (nothing
   * is started and nothing is closed). Otherwise calls `start`, then waits up to `timeoutMs`. If `start` throws, the
   * window is closed with `limit` and the error propagates.
   */
  fun run(timeoutMs: Long, start: (finish: () -> Unit) -> Unit): WindowRunOutcome {
    val mine = open() ?: return WindowRunOutcome.ALREADY_OPEN
    synchronized(lock) { latch = mine }
    try {
      start { closeIfMine(mine, "done") }
      if (!mine.await(timeoutMs, TimeUnit.MILLISECONDS)) closeIfMine(mine, "limit")
    } catch (e: InterruptedException) {
      closeIfMine(mine, "limit")
      throw e
    } catch (e: Throwable) {
      closeIfMine(mine, "limit")
      throw e
    }
    return WindowRunOutcome.CLOSED
  }

  /** WorkManager stopped the worker. Closes the window with `limit` if it is still this run's; frees the waiting thread. */
  fun cancel() {
    val mine = synchronized(lock) { latch } ?: return
    closeIfMine(mine, "limit")
  }

  // A late `finish` or `cancel` after the window closed must not close a newer window (a service one, say): once this
  // run's latch is counted down it is no longer ours to close.
  private fun closeIfMine(mine: CountDownLatch, reason: String) {
    synchronized(lock) { if (mine.count > 0L) release(reason) }
  }
}
