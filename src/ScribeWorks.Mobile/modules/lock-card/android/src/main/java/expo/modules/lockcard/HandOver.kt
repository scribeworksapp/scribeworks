package expo.modules.lockcard

/** Stop's hand-over to [LockedSyncService]. The system may refuse a foreground start from the background; Stop must survive it. */
object HandOver {
  /** True when the service was started. False (and [onRefused] told why) when the class is missing or the start is refused. */
  fun run(start: () -> Unit, onRefused: (Throwable) -> Unit): Boolean = try {
    start()
    true
  } catch (e: ClassNotFoundException) {
    onRefused(e)
    false
  } catch (e: IllegalStateException) {
    // ForegroundServiceStartNotAllowedException is one.
    onRefused(e)
    false
  } catch (e: SecurityException) {
    onRefused(e)
    false
  }
}

/** Counts the event names JS observes; the single sink detaches only when none is left. */
class ObservedEvents(private val attach: () -> Unit, private val detach: () -> Unit) {
  private var count = 0

  @Synchronized
  fun started() {
    count += 1
    if (count == 1) attach()
  }

  @Synchronized
  fun stopped() {
    if (count == 0) return
    count -= 1
    if (count == 0) detach()
  }

  @Synchronized
  fun destroyed() {
    count = 0
    detach()
  }
}
