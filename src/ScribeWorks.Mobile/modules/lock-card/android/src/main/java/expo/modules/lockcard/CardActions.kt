package expo.modules.lockcard

object CardActions {
  /** Starts the window (a failure is logged), then emits `action { id }` whatever happened: JS decides what a tap means. */
  fun handle(id: String?, startWindow: () -> Unit, log: (String, Throwable?) -> Unit) {
    if (id.isNullOrEmpty()) return
    try {
      startWindow()
    } catch (e: Exception) {
      log("The card button could not start the sync window", e)
    }
    SyncEvents.action(id)
  }
}
