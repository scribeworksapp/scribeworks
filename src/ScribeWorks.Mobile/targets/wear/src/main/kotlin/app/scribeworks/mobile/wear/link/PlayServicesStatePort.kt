package app.scribeworks.mobile.wear.link

import android.net.Uri
import app.scribeworks.mobile.wear.WatchProtocol
import com.google.android.gms.wearable.DataClient
import com.google.android.gms.wearable.DataEvent
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.tasks.await

internal class PlayServicesStatePort(private val client: DataClient) : StatePort {
  override suspend fun current(): ByteArray? {
    val uri = Uri.Builder().scheme("wear").path(WatchProtocol.STATE_PATH).build()
    val buffer = client.getDataItems(uri).await()
    try {
      // The state is the raw C1 bytes, never a DataMap.
      return buffer.firstOrNull { it.uri.path == WatchProtocol.STATE_PATH }?.data
    } finally {
      buffer.release()
    }
  }

  override fun changes(): Flow<ByteArray> =
    callbackFlow {
      val listener =
        DataClient.OnDataChangedListener { events ->
          for (event in events) {
            if (event.type != DataEvent.TYPE_CHANGED) continue
            if (event.dataItem.uri.path != WatchProtocol.STATE_PATH) continue
            event.dataItem.data?.let { trySend(it) }
          }
        }
      client.addListener(listener).await()
      awaitClose { client.removeListener(listener) }
    }
}
