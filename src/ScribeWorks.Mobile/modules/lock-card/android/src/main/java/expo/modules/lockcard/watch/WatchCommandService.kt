package expo.modules.lockcard.watch

import android.content.Intent
import android.util.Log
import com.google.android.gms.wearable.MessageEvent
import com.google.android.gms.wearable.WearableListenerService
import expo.modules.lockcard.RecorderController
import expo.modules.lockcard.RecorderService

/**
 * The rules for a watch command, with no Android types so a JVM test can drive them. A command never starts a
 * recording: nothing here yields [RecorderService.ACTION_START].
 */
class WatchCommandHandler(
  private val isRecording: () -> Boolean,
  private val gate: CommandGate,
  private val now: () -> Long,
  private val start: (action: String, recordingId: String) -> Unit,
) {
  fun handle(path: String, data: ByteArray) {
    if (path != WatchProtocol.COMMAND_PATH) return
    val command = WatchProtocol.decodeCommand(data)
    if (command == null) {
      Log.d(TAG, "Dropped an undecodable watch command")
      return
    }
    // `recording` is true only while a MediaRecorder runs (recording or paused), not while a start is merely reserved.
    if (!isRecording()) {
      // Android 8+ refuses startService from the background when no foreground service runs.
      Log.d(TAG, "Dropped watch command ${command.id}: nothing is recording")
      return
    }
    val action = gate.actionFor(command, now())
    if (action == null) {
      Log.d(TAG, "Dropped watch command ${command.id}")
      return
    }
    start(action, command.recordingId)
  }

  private companion object {
    const val TAG = "WatchCommandService"
  }
}

/**
 * Receives watch commands. [onMessageReceived] runs on a binder thread; [startService] is the hand-off, so the
 * recorder service's own thread applies the action exactly as it does for a tap on the card.
 */
class WatchCommandService : WearableListenerService() {
  private val handler = WatchCommandHandler(
    isRecording = { RecorderController.recording },
    gate = WatchLink.gate,
    now = System::currentTimeMillis,
    start = { action, recordingId ->
      try {
        startService(
          Intent(this, RecorderService::class.java)
            .setAction(action)
            .putExtra(RecorderService.EXTRA_RECORDING_ID, recordingId),
        )
      } catch (e: IllegalStateException) {
        // The recorder stopped between the check and the hand-off.
        Log.d("WatchCommandService", "Dropped watch command: the recorder service is gone", e)
      }
    },
  )

  override fun onMessageReceived(event: MessageEvent) {
    handler.handle(event.path, event.data)
  }
}
