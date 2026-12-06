package expo.modules.lockcard.watch

import expo.modules.lockcard.RecorderService

/**
 * The C2 rules the phone applies before it acts on a watch command: not stale, not a duplicate, a known command.
 * The recording id is not checked here; the recorder checks it under its own lock in the step that applies the action.
 * Thread-safe: messages arrive on binder threads.
 */
class CommandGate(private val capacity: Int = 64) {
  companion object {
    const val MAX_SKEW_MS = 5_000L
  }

  // Overflow-safe: a decoded sentAtMs can be any Long, so the difference is only taken after the range check.
  private fun withinSkew(now: Long, sentAtMs: Long): Boolean =
    sentAtMs >= now - MAX_SKEW_MS && sentAtMs <= now + MAX_SKEW_MS

  private val seen = LinkedHashSet<String>()

  /** The [RecorderService] action for [command], remembering its id, or null. Never [RecorderService.ACTION_START]. */
  fun actionFor(command: WatchCommand, nowWallMs: Long): String? {
    val action = when (command.command) {
      "pause" -> RecorderService.ACTION_PAUSE
      "resume" -> RecorderService.ACTION_RESUME
      "bookmark" -> RecorderService.ACTION_BOOKMARK
      "stop" -> RecorderService.ACTION_STOP
      else -> return null
    }
    if (!withinSkew(nowWallMs, command.sentAtMs)) return null
    synchronized(seen) {
      if (command.id in seen) return null
      seen.add(command.id)
      if (seen.size > capacity) seen.remove(seen.first())
    }
    return action
  }
}
