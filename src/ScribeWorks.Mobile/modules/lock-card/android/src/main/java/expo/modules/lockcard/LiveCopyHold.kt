package expo.modules.lockcard

import java.util.concurrent.CompletableFuture
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException

/**
 * The recordings whose copy is still closing. Their pending stop stays out of what JS sees, and their files stay out of
 * the copy list and out of recovery, until the copy's end is known. Memory only: a kill drops it, and then the stop on
 * disk is simply visible.
 */
class CopyHold {
  private val ids: MutableSet<String> = ConcurrentHashMap.newKeySet<String>()

  fun hold(id: String) {
    ids.add(id)
  }

  fun release(id: String) {
    ids.remove(id)
  }

  fun held(): Set<String> = ids.toSet()

  fun visible(stops: List<PendingStop>): List<PendingStop> = stops.filter { it.id !in ids }
}

/** The order of a Stop, apart from the recorder, so the order and the failures run on the JVM. */
object StopFlow {
  /**
   * Under the controller's lock. Holds [copyId] back first, tells the copy to stop before the recorder is finished (the
   * m4a ends when the recorder stops, so the copy must not run on while that takes its time), then writes the stop. If
   * anything throws, the hold is lifted and the error goes on: nothing may stay hidden.
   */
  fun <T> stopLocked(hold: CopyHold, copyId: String?, stopCopy: () -> Unit, finishRecorder: () -> Unit, writeStop: () -> T): T {
    if (copyId != null) hold.hold(copyId)
    try {
      runCatching(stopCopy)
      finishRecorder()
      return writeStop()
    } catch (t: Throwable) {
      if (copyId != null) hold.release(copyId)
      throw t
    }
  }

  /** The service and the card are only ended when no new recording started during the wait. */
  fun endIfIdle(active: () -> Boolean, end: () -> Unit) {
    if (!active()) end()
  }
}

/**
 * After Stop: the copy's end and the length check run off the caller's thread, and the whole wait is bounded by
 * [budgetMs]. A check that is not done by then counts as drifted, once; a late result changes nothing. The hold is
 * lifted when this returns, whatever happened.
 */
class StopSettle(private val async: (Runnable) -> Unit = { Thread(it, "live-copy-check").also { t -> t.isDaemon = true }.start() }) {
  fun settle(hold: CopyHold, id: String, budgetMs: Long, check: () -> Boolean, onDrifted: () -> Unit) {
    try {
      val verdict = CompletableFuture<Boolean>()
      val drifted = try {
        async(Runnable { verdict.complete(runCatching(check).getOrDefault(true)) })
        verdict.get(budgetMs, TimeUnit.MILLISECONDS)
      } catch (_: TimeoutException) {
        true
      } catch (_: Throwable) {
        true
      }
      if (drifted) runCatching(onDrifted)
    } finally {
      hold.release(id)
    }
  }
}
