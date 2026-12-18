package expo.modules.lockcard

import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** What a worker window needs before WorkManager runs it. Pure data, so the mapping from a reason is testable on the JVM. */
data class WindowConstraintSpec(val network: Network, val requiresCharging: Boolean, val delayMs: Long) {
  enum class Network { UNMETERED, CONNECTED }

  companion object {
    /**
     * The four reasons of C1's `schedule`. Anything else is a bug in the caller and is refused. Every reason keeps its
     * delay: JS asks for one after a window that did nothing, when the constraint may hold already.
     */
    fun forReason(reason: String, delayMs: Long): WindowConstraintSpec {
      val delay = delayMs.coerceAtLeast(0)
      return when (reason) {
        "wifi" -> WindowConstraintSpec(Network.UNMETERED, false, delay)
        "network" -> WindowConstraintSpec(Network.CONNECTED, false, delay)
        "charging" -> WindowConstraintSpec(Network.CONNECTED, true, delay)
        "later" -> WindowConstraintSpec(Network.CONNECTED, false, delay)
        else -> throw IllegalArgumentException("Unknown schedule reason: $reason")
      }
    }
  }
}

/** The result of one [WindowRun.run]. */
enum class WindowRunOutcome { ALREADY_OPEN, CLOSED }

/**
 * One worker window, from open to close. The worker thread calls [run]; it blocks on the latch that [Windows] hands out.
 * The latch is counted down by whoever closes the window: JS `end` (through [Windows.release]), the headless task
 * finishing (`finish`, passed to `start`), the timeout, or an interrupt of the waiting thread (WorkManager stopped the worker). Every close this
 * class causes is a [Windows.release], so JS sees exactly one `closed` event whatever wins.
 *
 * Nothing here is Android: `start` is the only link to React Native.
 */
class WindowRun(
  private val open: () -> CountDownLatch? = Windows::openWorker,
  private val release: (CountDownLatch, String) -> Unit = { latch, reason -> Windows.releaseWorker(latch, reason) },
) {
  /**
   * Opens a worker window and holds it. Returns [WindowRunOutcome.ALREADY_OPEN] at once when any window is open (nothing
   * is started and nothing is closed). Otherwise calls `start`, then waits up to `timeoutMs`. `start` gets `finish` (the
   * task is done: closes as `done`) and `fail` (the task could not start, on whatever thread: closes as `limit`). If
   * `start` itself throws, the window is closed with `limit` and the error propagates.
   */
  fun run(timeoutMs: Long, start: (finish: () -> Unit, fail: (Throwable) -> Unit) -> Unit): WindowRunOutcome {
    val mine = open() ?: return WindowRunOutcome.ALREADY_OPEN
    try {
      start({ closeIfMine(mine, "done") }, { closeIfMine(mine, "limit") })
      if (!mine.await(timeoutMs, TimeUnit.MILLISECONDS)) closeIfMine(mine, "limit")
    } catch (e: Throwable) {
      closeIfMine(mine, "limit")
      throw e
    }
    return WindowRunOutcome.CLOSED
  }

  // A late `finish` or `fail` after the window closed must not close a newer window (a service one, say). The check that
  // this run's latch is still the current one and the close are one step under Windows' own lock.
  private fun closeIfMine(mine: CountDownLatch, reason: String) = release(mine, reason)
}

/**
 * Runs [body] on another thread (the UI thread, in the worker) and sends anything it throws to [fail] instead of letting
 * it reach that thread's uncaught handler, which would crash the app. [post] is the thread hop, abstracted so the JVM can
 * run it on a fake looper.
 */
fun postGuarded(post: (Runnable) -> Unit, fail: (Throwable) -> Unit, body: () -> Unit) {
  post(
    Runnable {
      try {
        body()
      } catch (e: Throwable) {
        fail(e)
      }
    },
  )
}
