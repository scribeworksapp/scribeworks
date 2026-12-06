package app.scribeworks.mobile.wear.link

import android.content.Context
import android.net.Uri
import app.scribeworks.mobile.wear.WatchProtocol
import com.google.android.gms.wearable.CapabilityClient
import com.google.android.gms.wearable.DataClient
import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.MessageClient
import com.google.android.gms.wearable.Wearable
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.launch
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

internal class PlayServicesPhoneNodesPort(private val client: CapabilityClient) : PhoneNodesPort {
  override suspend fun reachable(): Set<String> =
    client
      .getCapability(WatchProtocol.PHONE_CAPABILITY, CapabilityClient.FILTER_REACHABLE)
      .await()
      .nodes
      .map { it.id }
      .toSet()

  override fun changes(): Flow<Set<String>> =
    callbackFlow {
      // The listener reports every node with the capability, so ask again for the reachable ones.
      val listener =
        CapabilityClient.OnCapabilityChangedListener {
          launch { runCatching { reachable() }.onSuccess { trySend(it) } }
        }
      client.addListener(listener, WatchProtocol.PHONE_CAPABILITY).await()
      awaitClose { client.removeListener(listener) }
    }
}

internal class PlayServicesCommandPort(private val client: MessageClient) : CommandPort {
  override suspend fun send(nodeId: String, path: String, bytes: ByteArray) {
    client.sendMessage(nodeId, path, bytes).await()
  }
}

/** The one process-wide link, built from the application context. */
internal fun createDataLayerPhoneLink(
  context: Context,
  scope: kotlinx.coroutines.CoroutineScope,
): DataLayerPhoneLink {
  val app = context.applicationContext
  return DataLayerPhoneLink(
    PlayServicesStatePort(Wearable.getDataClient(app)),
    PlayServicesPhoneNodesPort(Wearable.getCapabilityClient(app)),
    PlayServicesCommandPort(Wearable.getMessageClient(app)),
    scope,
  )
}
