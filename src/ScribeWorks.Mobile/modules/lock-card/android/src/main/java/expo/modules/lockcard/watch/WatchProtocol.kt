package expo.modules.lockcard.watch

import org.json.JSONObject

/** C1: phone to watch. There is no field for a title, a person or text, by design. */
data class WatchState(
  val phase: String,
  val recordingId: String,
  val elapsedMs: Long,
  val sentAtMs: Long,
  val bookmarkCount: Int,
) {
  companion object {
    /** Maps a RecorderStatus (as [expo.modules.lockcard.RecorderController.status] builds it) to the C1 message. */
    fun fromStatus(status: Map<String, Any?>, sentAtMs: Long): WatchState {
      val phase = status["phase"] as? String
      if (phase != "recording" && phase != "paused") {
        return WatchState("idle", "", 0, sentAtMs, 0)
      }
      return WatchState(
        phase = phase,
        recordingId = status["id"] as? String ?: "",
        elapsedMs = (status["elapsedMs"] as? Number)?.toLong() ?: 0,
        sentAtMs = sentAtMs,
        bookmarkCount = (status["bookmarkCount"] as? Number)?.toInt() ?: 0,
      )
    }
  }
}

/** C2: watch to phone. */
data class WatchCommand(
  val id: String,
  val command: String,
  val recordingId: String,
  val sentAtMs: Long,
)

/** The C1/C2 codec. Decoders ignore unknown keys and return null on a wrong version, a missing field or a wrong type. */
object WatchProtocol {
  const val STATE_PATH = "/scribeworks/recorder/state"
  const val COMMAND_PATH = "/scribeworks/recorder/command"
  const val PHONE_CAPABILITY = "scribeworks_phone"
  const val WATCH_CAPABILITY = "scribeworks_watch"

  private const val VERSION = 1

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

  fun decodeState(bytes: ByteArray): WatchState? {
    val json = parse(bytes) ?: return null
    val bookmarks = integer(json, "bookmarkCount") ?: return null
    if (bookmarks < Int.MIN_VALUE || bookmarks > Int.MAX_VALUE) return null
    return WatchState(
      phase = json.opt("phase") as? String ?: return null,
      recordingId = json.opt("recordingId") as? String ?: return null,
      elapsedMs = integer(json, "elapsedMs") ?: return null,
      sentAtMs = integer(json, "sentAtMs") ?: return null,
      bookmarkCount = bookmarks.toInt(),
    )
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
    return WatchCommand(
      id = json.opt("id") as? String ?: return null,
      command = json.opt("command") as? String ?: return null,
      recordingId = json.opt("recordingId") as? String ?: return null,
      sentAtMs = integer(json, "sentAtMs") ?: return null,
    )
  }

  /** The parsed object when it is JSON with `v` equal to 1 (as a whole number), else null. */
  private fun parse(bytes: ByteArray): JSONObject? {
    val json = try {
      JSONObject(String(bytes, Charsets.UTF_8))
    } catch (_: Exception) {
      return null
    }
    return if (integer(json, "v") == VERSION.toLong()) json else null
  }

  /** A whole JSON number, not a string, a boolean or a fraction. */
  private fun integer(json: JSONObject, key: String): Long? =
    when (val value = json.opt(key)) {
      is Int -> value.toLong()
      is Long -> value
      else -> null
    }
}
