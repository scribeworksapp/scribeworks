package app.scribeworks.mobile.wear.link

import com.google.android.gms.wearable.MessageClient
import kotlinx.coroutines.tasks.await

internal class PlayServicesCommandPort(private val client: MessageClient) : CommandPort {
  override suspend fun send(nodeId: String, path: String, bytes: ByteArray) {
    client.sendMessage(nodeId, path, bytes).await()
  }
}
