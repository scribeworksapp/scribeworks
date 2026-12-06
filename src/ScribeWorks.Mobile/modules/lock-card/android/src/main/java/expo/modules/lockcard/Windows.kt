package expo.modules.lockcard

import java.util.concurrent.CountDownLatch

/**
 * Which background window is open, and who may open one. One at a time: a foreground-service window ([Kind.SERVICE]) or a
 * WorkManager window ([Kind.WORKER]). `end` from JS goes through [release], which closes whichever is open and frees the
 * latch a worker is waiting on. Opening and closing report `window` events through [SyncEvents].
 */
object Windows {
  enum class Kind(val wire: String) { SERVICE("service"), WORKER("worker") }

  private val lock = Any()
  private var open: Kind? = null
  private var latch: CountDownLatch? = null

  val openKind: Kind?
    get() = synchronized(lock) { open }

  val isOpen: Boolean
    get() = synchronized(lock) { open != null }

  /** Opens the foreground-service window. False when any window is already open. */
  fun openService(): Boolean = synchronized(lock) {
    if (open != null) return false
    open = Kind.SERVICE
    SyncEvents.window("open", Kind.SERVICE.wire)
    true
  }

  /**
   * Opens a worker window. Null when any window is already open. The worker waits on the latch, which [release] counts
   * down, so the worker's `doWork` returns exactly when the window closes.
   */
  fun openWorker(): CountDownLatch? = synchronized(lock) {
    if (open != null) return null
    val fresh = CountDownLatch(1)
    open = Kind.WORKER
    latch = fresh
    SyncEvents.window("open", Kind.WORKER.wire)
    fresh
  }

  /** Closes the open window and returns its kind, or null (and sends nothing) when none is open. */
  fun release(reason: String): Kind? = synchronized(lock) {
    val closing = open ?: return null
    open = null
    val waiting = latch
    latch = null
    SyncEvents.window("closed", closing.wire, reason)
    waiting?.countDown()
    closing
  }

  /**
   * Closes the window only if it is still the worker window whose latch is [mine]. The check and the close happen under
   * one lock, so a worker that times out late cannot close a service window that opened after its own window closed.
   * Null (and nothing sent) when [mine] is not the current latch.
   */
  fun releaseWorker(mine: CountDownLatch, reason: String): Kind? = synchronized(lock) {
    if (latch !== mine) null else release(reason)
  }

  /** Closes the open window only if it is of [kind], atomically. JS `end` uses it so it never closes a window of another kind. */
  fun releaseIf(kind: Kind, reason: String): Kind? = synchronized(lock) {
    if (open != kind) null else release(reason)
  }

  /** Forgets any open window without events. For tests, which share the process-wide object. */
  internal fun reset() {
    synchronized(lock) {
      latch?.countDown()
      open = null
      latch = null
    }
  }
}
