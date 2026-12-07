package app.scribeworks.mobile.wear

import android.content.Context
import app.scribeworks.mobile.wear.link.createDataLayerPhoneLink
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

object PhoneLinks {
  @Volatile private var link: PhoneLink? = null

  /** One Data Layer link per process, shared by the app screen, the Tile and the ongoing activity. */
  fun get(context: Context): PhoneLink =
    link
      ?: synchronized(this) {
        link
          ?: createDataLayerPhoneLink(context, CoroutineScope(SupervisorJob() + Dispatchers.Default)).also { link = it }
      }
}

/** Never connected: nothing reaches the phone. */
object OfflinePhoneLink : PhoneLink {
  override val state: StateFlow<LinkState> = MutableStateFlow(LinkState.NotConnected)

  override suspend fun send(command: String, recordingId: String): SendResult = SendResult.NOT_CONNECTED
}
