package expo.modules.lockcard

import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationManagerCompat
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val START_TIMEOUT_MS = 5_000L

class LockCardModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw CodedException("ERR_NO_CONTEXT", "No Android context", null)

  private val listener = object : RecorderListener {
    override fun onStatus(status: Map<String, Any?>) {
      sendEvent("onStatus", status)
    }

    override fun onStopped(stop: PendingStop) {
      sendEvent("onStopped", stop.toMap())
    }
  }

  private fun send(action: String) {
    val intent = Intent(context, RecorderService::class.java).setAction(action)
    if (action == RecorderService.ACTION_START) context.startForegroundService(intent) else context.startService(intent)
  }

  override fun definition() = ModuleDefinition {
    Name("LockCard")

    Events("onStatus", "onStopped")

    OnCreate { RecorderController.listener = listener }

    OnDestroy { if (RecorderController.listener === listener) RecorderController.listener = null }

    AsyncFunction("start") {
      val handshake = try {
        RecorderController.reserve()
      } catch (e: IllegalStateException) {
        throw CodedException("ERR_ALREADY_RECORDING", "A recording is already in progress", e)
      }
      try {
        send(RecorderService.ACTION_START)
        // Resolves only after the service called startForeground and the MediaRecorder started.
        handshake.await(START_TIMEOUT_MS)
      } catch (e: Exception) {
        RecorderController.startFailed(context, e, handshake)
        throw CodedException("ERR_START_FAILED", "The recorder could not start: ${e.message}", e)
      }
      RecorderController.status()
    }

    AsyncFunction("pause") { RecorderController.pause(context) }

    AsyncFunction("resume") { RecorderController.resume(context) }

    AsyncFunction("bookmark") { RecorderController.bookmark(context) }

    AsyncFunction("stop") {
      val stop = RecorderController.stop(context) ?: throw CodedException("ERR_NOT_RECORDING", "No recording is in progress", null)
      stop.toMap()
    }

    AsyncFunction("discard") { RecorderController.discard(context) }

    Function("getStatus") { RecorderController.status() }

    AsyncFunction("pendingStops") { PendingStops.list(context).map { it.toMap() } }

    AsyncFunction("ackStop") { id: String -> PendingStops.ack(context, id) }

    AsyncFunction("cardsEnabled") { NotificationManagerCompat.from(context).areNotificationsEnabled() }
  }
}
