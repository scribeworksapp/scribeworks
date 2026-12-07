package expo.modules.lockcard

/**
 * The one place that sends the LockedSync events (`window`, `action`, `thermal`). It is process-wide, because a service,
 * a worker and a receiver all report into the one JS module that is observing. Events that arrive while no JS observer
 * is attached are queued and flushed, in order, when one attaches.
 */
object SyncEvents {
  fun interface Sink {
    fun send(name: String, body: Map<String, Any?>)
  }

  /** The queue is bounded so a long headless-less stretch cannot grow it; the oldest events go first. */
  const val MAX_QUEUED = 64

  private val lock = Any()
  private var sink: Sink? = null
  private val queue = ArrayDeque<Pair<String, Map<String, Any?>>>()

  fun window(state: String, kind: String, reason: String? = null) {
    val body = mutableMapOf<String, Any?>("state" to state, "kind" to kind)
    if (reason != null) body["reason"] = reason
    emit("window", body)
  }

  fun action(id: String) = emit("action", mapOf("id" to id))

  fun thermal(hot: Boolean) = emit("thermal", mapOf("hot" to hot))

  /** JS started observing: this sink gets everything queued so far, in order, then every later event directly. */
  fun attach(target: Sink) {
    synchronized(lock) {
      sink = target
      while (queue.isNotEmpty()) {
        val (name, body) = queue.removeFirst()
        target.send(name, body)
      }
    }
  }

  /** JS stopped observing. Only the sink that is attached can detach itself; later events queue again. */
  fun detach(target: Sink) {
    synchronized(lock) { if (sink === target) sink = null }
  }

  private fun emit(name: String, body: Map<String, Any?>) {
    synchronized(lock) {
      val current = sink
      if (current != null) {
        current.send(name, body)
        return
      }
      if (queue.size >= MAX_QUEUED) queue.removeFirst()
      queue.addLast(name to body)
    }
  }

  /** Drops the sink and the queue. For tests, which share the process-wide object. */
  internal fun reset() {
    synchronized(lock) {
      sink = null
      queue.clear()
    }
  }
}
