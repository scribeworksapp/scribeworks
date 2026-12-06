package app.scribeworks.mobile.wear.link

import kotlinx.coroutines.flow.Flow

/** One of the three Play Services clients, as a small interface so JVM tests can fake it. */
interface PhoneNodesPort {
  /** The ids of the reachable nodes with the phone capability. */
  suspend fun reachable(): Set<String>

  /** The reachable ids again after each change. Listening starts when collected. */
  fun changes(): Flow<Set<String>>
}
