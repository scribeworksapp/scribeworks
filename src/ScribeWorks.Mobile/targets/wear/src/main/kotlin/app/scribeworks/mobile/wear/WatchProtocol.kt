package app.scribeworks.mobile.wear

import org.json.JSONException
import org.json.JSONObject

/** C1: the state the phone publishes. There is no title and no other field; the watch never learns more than this. */
data class WatchState(
  val phase: String,
  val recordingId: String,
  val elapsedMs: Long,
  val sentAtMs: Long,
  val bookmarkCount: Int,
)

/** C2: a command the watch sends. */
data class WatchCommand(
  val id: String,
  val command: String,
  val recordingId: String,
  val sentAtMs: Long,
)

/**
 * This is a copy of the phone module's WatchProtocol (modules/lock-card, C3): the two apps ship separately, so each has
 * its own, and both are tested against the goldens in modules/lock-card/fixtures.
 */
object WatchProtocol {
  const val STATE_PATH = "/scribeworks/recorder/state"
  const val COMMAND_PATH = "/scribeworks/recorder/command"
  const val PHONE_CAPABILITY = "scribeworks_phone"
  const val WATCH_CAPABILITY = "scribeworks_watch"

  private const val VERSION = 1
  private val PHASES = setOf("recording", "paused", "idle")
  private val COMMANDS = setOf("pause", "resume", "bookmark", "stop")

  fun encodeState(state: WatchState): ByteArray =
    JSONObject()
      .put("v", VERSION)
      .put("phase", state.phase)
      .put("recordingId", state.recordingId)
      .put("elapsedMs", state.elapsedMs)
      .put("sentAtMs", state.sentAtMs)
      .put("bookmarkCount", state.bookmarkCount)
      .toString()
      .toByteArray(Charsets.UTF_8)

  /** Null when `v` isn't 1 or a field is missing or of the wrong type; unknown keys are ignored. */
  fun decodeState(bytes: ByteArray): WatchState? {
    val json = parse(bytes) ?: return null
    if (json.integral("v") != VERSION.toLong()) return null
    val phase = json.text("phase")?.takeIf { it in PHASES } ?: return null
    val recordingId = json.text("recordingId") ?: return null
    val elapsedMs = json.integral("elapsedMs") ?: return null
    val sentAtMs = json.integral("sentAtMs") ?: return null
    val bookmarkCount = json.integral("bookmarkCount")?.takeIf { it in 0..Int.MAX_VALUE } ?: return null
    return WatchState(phase, recordingId, elapsedMs, sentAtMs, bookmarkCount.toInt())
  }

  fun encodeCommand(command: WatchCommand): ByteArray =
    JSONObject()
      .put("v", VERSION)
      .put("id", command.id)
      .put("command", command.command)
      .put("recordingId", command.recordingId)
      .put("sentAtMs", command.sentAtMs)
      .toString()
      .toByteArray(Charsets.UTF_8)

  fun decodeCommand(bytes: ByteArray): WatchCommand? {
    val json = parse(bytes) ?: return null
    if (json.integral("v") != VERSION.toLong()) return null
    val id = json.text("id") ?: return null
    val command = json.text("command")?.takeIf { it in COMMANDS } ?: return null
    val recordingId = json.text("recordingId") ?: return null
    val sentAtMs = json.integral("sentAtMs") ?: return null
    return WatchCommand(id, command, recordingId, sentAtMs)
  }

  private fun parse(bytes: ByteArray): JSONObject? =
    try {
      JSONObject(String(bytes, Charsets.UTF_8))
    } catch (e: JSONException) {
      null
    }

  // org.json coerces ("1" to 1, 1 to "1"), so check the type rather than ask for a coerced value.
  private fun JSONObject.text(key: String): String? = opt(key) as? String

  private fun JSONObject.integral(key: String): Long? =
    when (val value = opt(key)) {
      is Int -> value.toLong()
      is Long -> value
      else -> null
    }
}
