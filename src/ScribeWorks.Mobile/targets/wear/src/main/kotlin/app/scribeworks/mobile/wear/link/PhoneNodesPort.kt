package app.scribeworks.mobile.wear.link

/** The phone nodes, as a small interface so JVM tests can fake it. */
interface PhoneNodesPort {
  /** The ids of the reachable nodes with the phone capability. */
  suspend fun reachable(): Set<String>

  /** Calls onChange when the capability's nodes change (look up `reachable` again). Returns once registered. */
  suspend fun register(onChange: () -> Unit): AutoCloseable
}
