package app.scribeworks.mobile.wear.link

import app.scribeworks.mobile.wear.WatchProtocol
import com.google.android.gms.wearable.CapabilityClient
import kotlinx.coroutines.tasks.await

internal class PlayServicesPhoneNodesPort(private val client: CapabilityClient) : PhoneNodesPort {
  override suspend fun reachable(): Set<String> =
    client
      .getCapability(WatchProtocol.PHONE_CAPABILITY, CapabilityClient.FILTER_REACHABLE)
      .await()
      .nodes
      .map { it.id }
      .toSet()

  override suspend fun register(onChange: () -> Unit): AutoCloseable {
    val listener = CapabilityClient.OnCapabilityChangedListener { onChange() }
    // Remove with the same capability-name overload that added it.
    return registerOrRollback(
      add = { client.addListener(listener, WatchProtocol.PHONE_CAPABILITY).await() },
      remove = { client.removeListener(listener, WatchProtocol.PHONE_CAPABILITY) },
    )
  }
}
