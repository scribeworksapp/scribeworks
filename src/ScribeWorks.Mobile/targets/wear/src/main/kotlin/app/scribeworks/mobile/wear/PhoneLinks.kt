package app.scribeworks.mobile.wear

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

object PhoneLinks {
  // TODO: return the Data Layer link instead of the offline one.
  @Suppress("UNUSED_PARAMETER")
  fun get(context: Context): PhoneLink = OfflinePhoneLink
}

/** Never connected: nothing reaches the phone. */
object OfflinePhoneLink : PhoneLink {
  override val state: StateFlow<LinkState> = MutableStateFlow(LinkState.NotConnected)

  override suspend fun send(command: String, recordingId: String): SendResult = SendResult.NOT_CONNECTED
}
