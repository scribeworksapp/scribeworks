package expo.modules.lockcard

import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationManagerCompat
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class LockCardModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw CodedException("ERR_NO_CONTEXT", "No Android context", null)

  private fun send(action: String) {
    val intent = Intent(context, RecorderService::class.java).setAction(action)
    if (action == RecorderService.ACTION_START) context.startForegroundService(intent) else context.startService(intent)
  }

  private fun idleStatus(): Map<String, Any?> = mapOf(
    "phase" to "idle",
    "id" to null,
    "elapsedMs" to 0,
    "meteringDb" to null,
    "bookmarkCount" to 0,
  )

  override fun definition() = ModuleDefinition {
    Name("LockCard")

    Events("onStatus", "onStopped")

    AsyncFunction("start") {
      send(RecorderService.ACTION_START)
      idleStatus() // TODO: resolve with the real status once the service owns the recorder.
    }

    AsyncFunction("pause") { send(RecorderService.ACTION_PAUSE) }

    AsyncFunction("resume") { send(RecorderService.ACTION_RESUME) }

    AsyncFunction("bookmark") { send(RecorderService.ACTION_BOOKMARK) }

    AsyncFunction("stop") {
      send(RecorderService.ACTION_STOP)
      // TODO: resolve with the PendingStop the service wrote; until the recorder exists there is none.
      throw CodedException("ERR_NOT_RECORDING", "The recorder is not implemented yet", null)
    }

    AsyncFunction("discard") { send(RecorderService.ACTION_DISCARD) }

    Function("getStatus") { idleStatus() } // TODO: read the service's real status.

    AsyncFunction("pendingStops") { PendingStops.list(context).map { it.toMap() } }

    AsyncFunction("ackStop") { id: String -> PendingStops.ack(context, id) }

    AsyncFunction("cardsEnabled") { NotificationManagerCompat.from(context).areNotificationsEnabled() }
  }
}
