package app.scribeworks.mobile.wear.link

/** The Data Layer item at STATE_PATH, as a small interface so JVM tests can fake it. */
interface StatePort {
  /** The bytes of the item now, or null when there is none. */
  suspend fun current(): ByteArray?

  /** Starts listening and returns once the listener is registered. Close the result to stop. */
  suspend fun register(onChange: (ByteArray) -> Unit): AutoCloseable
}
