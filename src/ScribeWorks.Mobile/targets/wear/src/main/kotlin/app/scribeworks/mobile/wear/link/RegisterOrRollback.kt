package app.scribeworks.mobile.wear.link

/**
 * Runs a listener registration and returns a handle that removes it.
 *
 * If the registration is cancelled or fails part-way, the listener may still go live afterwards, so `remove` runs
 * before the exception continues. Without this the cleanup handle would never be returned.
 */
internal suspend fun registerOrRollback(add: suspend () -> Unit, remove: () -> Unit): AutoCloseable {
  try {
    add()
  } catch (e: Throwable) {
    remove()
    throw e
  }
  return AutoCloseable { remove() }
}
