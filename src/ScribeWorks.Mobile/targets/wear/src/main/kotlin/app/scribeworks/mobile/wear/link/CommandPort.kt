package app.scribeworks.mobile.wear.link

/** One of the three Play Services clients, as a small interface so JVM tests can fake it. */
interface CommandPort {
  suspend fun send(nodeId: String, path: String, bytes: ByteArray)
}
