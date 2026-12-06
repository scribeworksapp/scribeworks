package app.scribeworks.mobile.wear.link

import android.net.Uri
import app.scribeworks.mobile.wear.WatchProtocol
import com.google.android.gms.wearable.DataClient
import com.google.android.gms.wearable.DataEvent
import kotlinx.coroutines.tasks.await

internal class PlayServicesStatePort(private val client: DataClient) : StatePort {
  override suspend fun current(): ByteArray? {
    // The phone created the item, so look it up on any node: wear://*/path.
    val uri = Uri.Builder().scheme("wear").authority("*").path(WatchProtocol.STATE_PATH).build()
    val buffer = client.getDataItems(uri).await()
    try {
      // The state is the raw C1 bytes, never a DataMap.
      return buffer.firstOrNull { it.uri.path == WatchProtocol.STATE_PATH }?.data
    } finally {
      buffer.release()
    }
  }

  override suspend fun register(onChange: (ByteArray) -> Unit): AutoCloseable {
    val listener =
      DataClient.OnDataChangedListener { events ->
        for (event in events) {
          if (event.type != DataEvent.TYPE_CHANGED) continue
          if (event.dataItem.uri.path != WatchProtocol.STATE_PATH) continue
          event.dataItem.data?.let(onChange)
        }
      }
    return registerOrRollback(
      add = { client.addListener(listener).await() },
      remove = { client.removeListener(listener) },
    )
  }
}
