package expo.modules.lockcard

import android.content.Context
import android.app.StatusBarManager
import android.content.ComponentName
import android.content.Intent
import android.graphics.drawable.Icon
import android.os.Build
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.Promise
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

    override fun onLiveAudio(audio: LiveAudioInfo) {
      sendEvent("onLiveAudio", audio.toMap())
    }

    override fun onLiveAudioEnded(id: String, reason: String) {
      sendEvent("onLiveAudioEnded", mapOf("id" to id, "reason" to reason))
    }
  }

  private fun send(action: String) {
    val intent = Intent(context, RecorderService::class.java).setAction(action)
    if (action == RecorderService.ACTION_START) context.startForegroundService(intent) else context.startService(intent)
  }

  override fun definition() = ModuleDefinition {
    Name("LockCard")

    Events("onStatus", "onStopped", "onLiveAudio", "onLiveAudioEnded")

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

    AsyncFunction("setLiveCopyEnabled") { enabled: Boolean -> LiveCopyPrefs.setEnabled(context, enabled) }

    Function("getLiveAudio") { RecorderController.liveAudio()?.toMap() }

    AsyncFunction("liveCopies") {
      RecorderController.liveCopies(context).map { mapOf("id" to it.id, "durationMs" to it.durationMs) }
    }

    AsyncFunction("removeLiveCopy") { id: String -> RecorderController.removeLiveCopy(context, id) }

    AsyncFunction("recoverLiveCopy") { id: String -> RecorderController.recoverLiveCopy(context, id) }

    AsyncFunction("pendingStops") { RecorderController.pendingStops(context).map { it.toMap() } }

    AsyncFunction("ackStop") { id: String -> PendingStops.ack(context, id) }

    AsyncFunction("cardsEnabled") { CardSettings.cardsEnabled(context) }

    AsyncFunction("setLockStartEnabled") { enabled: Boolean ->
      LockStartPrefs.setEnabled(context, enabled)
      LockStart.refreshTile(context)
    }

    AsyncFunction("lockStartStatus") {
      mapOf(
        "enabled" to LockStartPrefs.enabled(context),
        "supported" to true,
        "tileAdded" to LockStartPrefs.tileAdded(context),
        "recordEntry" to RecordEntry.isEnabled(context),
      )
    }

    AsyncFunction("setRecordEntryEnabled") { enabled: Boolean ->
      RecordEntry.setEnabled(context, enabled)
    }

    AsyncFunction("requestAddTile") { promise: Promise ->
      if (Build.VERSION.SDK_INT < 33) {
        promise.resolve("unsupported")
        return@AsyncFunction
      }
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject(CodedException("ERR_NO_ACTIVITY", "No foreground activity to ask from", null))
        return@AsyncFunction
      }
      val manager = activity.getSystemService(StatusBarManager::class.java)
      manager.requestAddTileService(
        ComponentName(context, RecordTileService::class.java),
        "Record",
        Icon.createWithResource(context, R.drawable.ic_record_tile),
        context.mainExecutor,
      ) { code ->
        val result = when (code) {
          StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_ADDED -> "added"
          StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_ALREADY_ADDED -> "alreadyAdded"
          else -> "notAdded"
        }
        if (result != "notAdded") LockStartPrefs.setTileAdded(context, true)
        promise.resolve(result)
      }
    }
  }
}
