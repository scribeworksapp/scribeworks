import Foundation

/// Wave-1 code emits through `SyncEvents.emit("window" | "action" | "thermal", body)` with the C1 body shapes; any thread may call it.
///
/// Events raised while no emitter is set (JS is not observing) are queued, at most `maxQueued`, oldest dropped first,
/// and flushed in order when an emitter is set. The emitter is never called while the lock is held.
enum SyncEvents {
  static let maxQueued = 64

  private static let lock = NSLock()
  private static var emitter: ((String, [String: Any]) -> Void)?
  private static var queue: [(String, [String: Any])] = []
  /// True while one thread is draining the queue. Emits that arrive meanwhile join the queue so order holds.
  private static var flushing = false

  static func emit(_ name: String, _ body: [String: Any]) {
    lock.lock()
    guard let fn = emitter, !flushing else {
      enqueueLocked(name, body)
      lock.unlock()
      return
    }
    lock.unlock()
    fn(name, body)
  }

  /// Sets (or, with nil, clears) the emitter. Setting one flushes the queue, in order, on the calling thread.
  static func setEmit(_ fn: ((String, [String: Any]) -> Void)?) {
    lock.lock()
    emitter = fn
    if fn == nil || flushing {
      // Clearing stops any flush in progress after its current call; an active flusher picks up the new emitter.
      lock.unlock()
      return
    }
    flushing = true
    lock.unlock()
    while true {
      lock.lock()
      guard let next = emitter, !queue.isEmpty else {
        flushing = false
        lock.unlock()
        return
      }
      let (name, body) = queue.removeFirst()
      lock.unlock()
      next(name, body)
    }
  }

  private static func enqueueLocked(_ name: String, _ body: [String: Any]) {
    if queue.count >= maxQueued { queue.removeFirst() }
    queue.append((name, body))
  }
}
