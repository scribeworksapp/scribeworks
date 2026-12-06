package expo.modules.lockcard.watch

import android.content.Intent
import android.util.Log
import com.google.android.gms.wearable.MessageEvent
import com.google.android.gms.wearable.WearableListenerService
import expo.modules.lockcard.RecorderController
import expo.modules.lockcard.RecorderService

/**
 * Receives watch commands. [onMessageReceived] runs on a binder thread; [startService] is the hand-off, so the
 * recorder service's own thread applies the action exactly as it does for a tap on the card. A command never starts a
 * recording: nothing here sends [RecorderService.ACTION_START].
 */
class WatchCommandService : WearableListenerService() {
  override fun onMessageReceived(event: MessageEvent) {
    if (event.path != WatchProtocol.COMMAND_PATH) return
    val command = WatchProtocol.decodeCommand(event.data)
    if (command == null) {
      Log.d(TAG, "Dropped an undecodable watch command")
      return
    }
    // `recording` is true only while a MediaRecorder runs (recording or paused), not while a start is merely reserved.
    if (!RecorderController.recording) {
      // Android 8+ refuses startService from the background when no foreground service runs.
      Log.d(TAG, "Dropped watch command ${command.id}: nothing is recording")
      return
    }
    val action = WatchLink.gate.actionFor(command, System.currentTimeMillis())
    if (action == null) {
      Log.d(TAG, "Dropped watch command ${command.id}")
      return
    }
    try {
      startService(
        Intent(this, RecorderService::class.java)
          .setAction(action)
          .putExtra(RecorderService.EXTRA_RECORDING_ID, command.recordingId),
      )
    } catch (e: IllegalStateException) {
      // The recorder stopped between the check and the hand-off.
      Log.d(TAG, "Dropped watch command ${command.id}: the recorder service is gone", e)
    }
  }

  private companion object {
    const val TAG = "WatchCommandService"
  }
}
