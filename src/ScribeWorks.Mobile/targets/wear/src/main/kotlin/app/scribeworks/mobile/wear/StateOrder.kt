package app.scribeworks.mobile.wear

/**
 * C1 ordering: the one rule every consumer of the phone's state uses, including the background listener (which
 * persists the last state it applied). An older state arriving late never overwrites a newer one.
 */
object StateOrder {
  /** A phone clock set backwards makes `sentAtMs` drop. A real late delivery is never this old: only the latest value is kept. */
  const val CLOCK_RESET_WINDOW_MS = 10 * 60 * 1000L

  fun apply(current: WatchState?, incoming: WatchState): WatchState {
    if (current == null) return incoming
    if (incoming.sentAtMs > current.sentAtMs) return incoming
    if (current.sentAtMs - incoming.sentAtMs > CLOCK_RESET_WINDOW_MS) return incoming
    return current
  }
}
