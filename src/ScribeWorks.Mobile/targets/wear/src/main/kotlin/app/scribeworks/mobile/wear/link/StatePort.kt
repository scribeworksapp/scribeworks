package app.scribeworks.mobile.wear.link

import kotlinx.coroutines.flow.Flow

/** One of the three Play Services clients, as a small interface so JVM tests can fake it. */
interface StatePort {
  /** The bytes of the item at STATE_PATH now, or null when there is none. */
  suspend fun current(): ByteArray?

  /** The bytes of every change to the item at STATE_PATH. Listening starts when collected. */
  fun changes(): Flow<ByteArray>
}
