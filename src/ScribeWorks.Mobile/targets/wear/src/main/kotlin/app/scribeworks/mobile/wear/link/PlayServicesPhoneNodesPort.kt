package app.scribeworks.mobile.wear.link

import app.scribeworks.mobile.wear.WatchProtocol
import com.google.android.gms.wearable.CapabilityClient
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await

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
