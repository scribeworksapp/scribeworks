package expo.modules.lockcard

import org.json.JSONObject
import java.io.File
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.ByteOrder

/** What `<id>.json` keeps beside the copy, so a leftover copy can become a recording. */
data class LiveCopyMeta(val startedAtMs: Long, val utcOffsetMinutes: Int, val startedFrom: StartedFrom) {
  fun encode(): String = JSONObject()
    .put("startedAtMs", startedAtMs)
    .put("utcOffsetMinutes", utcOffsetMinutes)
    .put("startedFrom", startedFrom.wire)
    .toString()

  companion object {
    fun decode(json: String): LiveCopyMeta {
      val o = JSONObject(json)
      return LiveCopyMeta(
        o.getLong("startedAtMs"),
        o.getInt("utcOffsetMinutes"),
        StartedFrom.fromWire(o.optString("startedFrom", null)),
      )
    }
  }
}

data class LiveCopyInfo(val id: String, val durationMs: Long)

/**
 * The copy's files under [root] (the app's files folder): `live/<id>.wav` and `live/<id>.json`; a recovered copy goes to
 * `recordings/<id>.wav`. The WAV is 16-bit little-endian mono 16 kHz PCM behind a 44-byte header.
 */
object LiveCopyFiles {
  const val HEADER_BYTES = 44
  private const val BYTES_PER_MS = 32L

  fun liveDir(root: File) = File(root, "live")

  fun wav(root: File, id: String) = File(liveDir(root), "$id.wav")

  fun meta(root: File, id: String) = File(liveDir(root), "$id.json")

  fun recordingWav(root: File, id: String) = File(File(root, "recordings"), "$id.wav")

  fun recordingM4a(root: File, id: String) = File(File(root, "recordings"), "$id.m4a")

  fun header(dataBytes: Long): ByteArray {
    val b = ByteBuffer.allocate(HEADER_BYTES).order(ByteOrder.LITTLE_ENDIAN)
    b.put("RIFF".toByteArray()).putInt((36 + dataBytes).toInt()).put("WAVE".toByteArray())
    b.put("fmt ".toByteArray()).putInt(16).putShort(1.toShort()).putShort(1.toShort()).putInt(16_000).putInt(32_000).putShort(2.toShort()).putShort(16.toShort())
    b.put("data".toByteArray()).putInt(dataBytes.toInt())
    return b.array()
  }

  /** Writes the sizes the file's own length gives (a stray odd byte is cut) and returns the length in bytes. */
  fun repairHeader(file: File): Long {
    RandomAccessFile(file, "rw").use { raf ->
      val data = max0(raf.length() - HEADER_BYTES) / 2 * 2
      if (raf.length() < HEADER_BYTES) {
        raf.setLength(0)
        raf.write(header(0))
        return 0
      }
      raf.setLength(HEADER_BYTES + data)
      raf.seek(0)
      raf.write(header(data))
      return data
    }
  }

  /** The recorded time in the file, from its length: the header of a copy that was killed says nothing. */
  fun lengthMs(file: File): Long = max0(file.length() - HEADER_BYTES) / BYTES_PER_MS

  /** Every copy in the folder except those in [writing]. */
  fun list(root: File, writing: Set<String>): List<LiveCopyInfo> =
    (liveDir(root).listFiles { f -> f.isFile && f.name.endsWith(".wav") } ?: emptyArray())
      .map { it.name.removeSuffix(".wav") }
      .filter { it !in writing }
      .sorted()
      .map { LiveCopyInfo(it, lengthMs(wav(root, it))) }

  fun remove(root: File, id: String) {
    wav(root, id).delete()
    meta(root, id).delete()
  }

  /**
   * Makes a leftover copy an ordinary pending stop: appends it to [pendingFile], moves the repaired file to
   * `recordings/<id>.wav`, then deletes the broken m4a. Another pending stop with the id, an id being written, and an
   * unknown id do nothing. A pending stop for the `.wav` whose move was cut short is finished instead. Returns whether
   * anything was done.
   */
  fun recover(root: File, id: String, pendingFile: File, writing: Set<String>): Boolean {
    if (id in writing) return false
    val live = wav(root, id)
    val target = recordingWav(root, id)
    val uri = "file://${target.absolutePath}"
    val existing = PendingStops.list(pendingFile).filter { it.id == id }
    if (existing.isNotEmpty()) {
      if (existing.none { it.fileUri == uri }) return false
      if (!live.exists() && !recordingM4a(root, id).exists()) return false
      finishMove(root, id)
      return true
    }
    val metaFile = meta(root, id)
    if (!live.exists() || !metaFile.exists()) return false
    // A json that is empty or broken can't give a start time: the copy stays for JS to remove, and nothing throws.
    val info = runCatching { LiveCopyMeta.decode(metaFile.readText()) }.getOrNull() ?: return false
    val dataBytes = repairHeader(live)
    PendingStops.append(
      pendingFile,
      PendingStop(id, uri, max1(dataBytes / BYTES_PER_MS), info.startedAtMs, info.utcOffsetMinutes, emptyList(), info.startedFrom),
    )
    finishMove(root, id)
    return true
  }

  /**
   * Cleans what a kill left between recover's move and its deletes: a json with no wav is removed, and when a pending
   * stop for the moved `.wav` exists the broken m4a goes too. Copies in [writing] are left alone.
   */
  fun sweep(root: File, pendingFile: File, writing: Set<String>) {
    val jsons = liveDir(root).listFiles { f -> f.isFile && f.name.endsWith(".json") } ?: return
    val stops = PendingStops.list(pendingFile)
    for (json in jsons) {
      val id = json.name.removeSuffix(".json")
      if (id in writing || wav(root, id).exists()) continue
      val uri = "file://${recordingWav(root, id).absolutePath}"
      if (recordingWav(root, id).exists() && stops.any { it.id == id && it.fileUri == uri }) recordingM4a(root, id).delete()
      json.delete()
    }
  }

  private fun finishMove(root: File, id: String) {
    val live = wav(root, id)
    val target = recordingWav(root, id)
    if (live.exists()) {
      repairHeader(live)
      target.parentFile?.mkdirs()
      if (!live.renameTo(target)) throw java.io.IOException("Could not move ${live.path}")
    }
    recordingM4a(root, id).delete()
    meta(root, id).delete()
  }

  private fun max0(v: Long) = if (v < 0) 0 else v

  private fun max1(v: Long) = if (v < 1) 1 else v
}
