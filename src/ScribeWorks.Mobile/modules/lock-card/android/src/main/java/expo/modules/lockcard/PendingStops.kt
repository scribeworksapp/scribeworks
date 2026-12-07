package expo.modules.lockcard

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

data class PendingStop(
  val id: String,
  val fileUri: String,
  val durationMs: Long,
  val startedAtMs: Long,
  val utcOffsetMinutes: Int,
  val bookmarksMs: List<Long>,
  val startedFrom: StartedFrom,
) {
  fun toMap(): Map<String, Any> = mapOf(
    "id" to id,
    "fileUri" to fileUri,
    "durationMs" to durationMs,
    "startedAtMs" to startedAtMs,
    "utcOffsetMinutes" to utcOffsetMinutes,
    "bookmarksMs" to bookmarksMs,
    "startedFrom" to startedFrom.wire,
  )
}

/** The pending-stops file (C2): `<filesDir>/lock-card/pending-stops.json`, one lock, atomic writes. */
object PendingStops {
  private val lock = Any()

  fun encode(stops: List<PendingStop>): String {
    val array = JSONArray()
    for (stop in stops) {
      array.put(
        JSONObject()
          .put("id", stop.id)
          .put("fileUri", stop.fileUri)
          .put("durationMs", stop.durationMs)
          .put("startedAtMs", stop.startedAtMs)
          .put("utcOffsetMinutes", stop.utcOffsetMinutes)
          .put("bookmarksMs", JSONArray(stop.bookmarksMs))
          .put("startedFrom", stop.startedFrom.wire)
      )
    }
    return array.toString()
  }

  fun decode(json: String): List<PendingStop> {
    val array = JSONArray(json)
    return (0 until array.length()).map { i ->
      val o = array.getJSONObject(i)
      val marks = o.getJSONArray("bookmarksMs")
      PendingStop(
        id = o.getString("id"),
        fileUri = o.getString("fileUri"),
        durationMs = o.getLong("durationMs"),
        startedAtMs = o.getLong("startedAtMs"),
        utcOffsetMinutes = o.getInt("utcOffsetMinutes"),
        bookmarksMs = (0 until marks.length()).map { marks.getLong(it) },
        // Files written before the lock-screen start have no key: those recordings began in the app.
        startedFrom = StartedFrom.fromWire(o.optString("startedFrom", null)),
      )
    }
  }

  fun list(context: Context): List<PendingStop> = list(file(context))

  fun append(context: Context, stop: PendingStop) = append(file(context), stop)

  fun ack(context: Context, id: String) = ack(file(context), id)

  fun file(context: Context): File = File(File(context.filesDir, "lock-card"), "pending-stops.json")

  fun list(file: File): List<PendingStop> = synchronized(lock) { read(file) }

  fun append(file: File, stop: PendingStop) = synchronized(lock) { write(file, read(file) + stop) }

  fun ack(file: File, id: String) = synchronized(lock) {
    val all = read(file)
    val kept = all.filter { it.id != id }
    if (kept.size != all.size) write(file, kept)
  }

  private fun read(file: File): List<PendingStop> = if (file.exists()) decode(file.readText()) else emptyList()

  private fun write(file: File, stops: List<PendingStop>) {
    file.parentFile?.mkdirs()
    val temp = File(file.parentFile, file.name + ".tmp")
    temp.writeText(encode(stops))
    if (!temp.renameTo(file)) {
      temp.delete()
      throw java.io.IOException("Could not replace ${file.path}")
    }
  }
}
