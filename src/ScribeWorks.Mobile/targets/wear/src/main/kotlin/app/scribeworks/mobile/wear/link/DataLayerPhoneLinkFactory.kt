package app.scribeworks.mobile.wear.link

import android.content.Context
import com.google.android.gms.wearable.Wearable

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
