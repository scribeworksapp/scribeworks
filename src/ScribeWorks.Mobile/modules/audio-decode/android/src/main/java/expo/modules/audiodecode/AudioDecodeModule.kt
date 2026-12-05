package expo.modules.audiodecode

import android.util.Base64
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

class UnsupportedAudioCodedException(message: String) :
  CodedException("ERR_UNSUPPORTED_AUDIO", message, null)

class AudioDecodeModule : Module() {
  private val sessions = ConcurrentHashMap<String, DecodeSession>()

  override fun definition() = ModuleDefinition {
    Name("AudioDecode")

    AsyncFunction("open") { uri: String, fromMs: Double ->
      val context = appContext.reactContext ?: throw CodedException("ERR_NO_CONTEXT", "No Android context", null)
      try {
        val id = UUID.randomUUID().toString()
        sessions[id] = DecodeSession(context, uri, fromMs)
        id
      } catch (e: UnsupportedAudioException) {
        throw UnsupportedAudioCodedException(e.message ?: "Unsupported audio")
      }
    }

    // The next chunk as { startMs, data } with data = base64 of little-endian float32, or null at the end of the file.
    AsyncFunction("read") { id: String, chunkMs: Int ->
      val session = sessions[id] ?: throw CodedException("ERR_NO_SESSION", "Unknown decoder $id", null)
      val chunk = session.read(chunkMs)
      if (chunk == null) {
        null
      } else {
        val bytes = ByteBuffer.allocate(chunk.samples.size * 4).order(ByteOrder.LITTLE_ENDIAN)
        bytes.asFloatBuffer().put(chunk.samples)
        mapOf("startMs" to chunk.startMs, "data" to Base64.encodeToString(bytes.array(), Base64.NO_WRAP))
      }
    }

    AsyncFunction("close") { id: String -> sessions.remove(id)?.close() }

    OnDestroy { sessions.values.forEach { it.close() } }
  }
}
