package app.scribeworks.mobile.wear

import android.content.Context
import android.util.Log
import androidx.wear.tiles.TileService
import app.scribeworks.mobile.wear.ongoing.OngoingPort
import app.scribeworks.mobile.wear.ongoing.OngoingRecording
import app.scribeworks.mobile.wear.ongoing.PrefsLastStateStore
import app.scribeworks.mobile.wear.ongoing.WatchStateHandler
import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.WearableListenerService
import java.util.concurrent.atomic.AtomicBoolean

/** Wakes when the phone publishes a state, even with the app closed: keeps the ongoing activity and the Tile in step. */
class WatchStateListenerService : WearableListenerService() {
  override fun onDataChanged(events: DataEventBuffer) {
    val handler = handler(applicationContext)
    for (event in events) {
      if (event.type != DataEvent.TYPE_CHANGED) continue
      if (event.dataItem.uri.path != WatchProtocol.STATE_PATH) continue
      handler.handle(event.dataItem.data)
    }
  }

  private companion object {
    const val TAG = "WatchStateListener"
    val deniedLogged = AtomicBoolean(false)

    fun handler(context: Context): WatchStateHandler =
      WatchStateHandler(
        store = PrefsLastStateStore(context.getSharedPreferences(PrefsLastStateStore.NAME, Context.MODE_PRIVATE)),
        ongoing =
          object : OngoingPort {
            override fun show(state: WatchState) = OngoingRecording.show(context, state)

            override fun hide() = OngoingRecording.hide(context)
          },
        canPost = { OngoingRecording.canPost(context) },
        onPostDenied = {
          if (deniedLogged.compareAndSet(false, true)) Log.w(TAG, "Notifications are denied, so no ongoing activity is shown")
        },
        requestTileUpdate = {
          try {
            TileService.getUpdater(context).requestUpdate(RecorderTileService::class.java)
          } catch (e: RuntimeException) {
            Log.w(TAG, "Could not request a Tile update", e)
          }
        },
      )
  }
}
