package app.scribeworks.mobile.wear

import android.content.Context
import androidx.wear.protolayout.ResourceBuilders
import androidx.wear.protolayout.TimelineBuilders.Timeline
import androidx.wear.tiles.RequestBuilders
import androidx.wear.tiles.TileBuilders
import androidx.wear.tiles.TileService
import app.scribeworks.mobile.wear.tile.TileClicks
import app.scribeworks.mobile.wear.tile.tileLayout
import app.scribeworks.mobile.wear.tile.tileResources
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.guava.future
import kotlinx.coroutines.withTimeoutOrNull

/** The Tile (W7, W8). It has no collector of its own: each request reads the link's state, with a short wait if cold. */
class RecorderTileService : TileService() {
  private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

  override fun onTileRequest(requestParams: RequestBuilders.TileRequest): ListenableFuture<TileBuilders.Tile> =
    serviceScope.future {
      val link = PhoneLinks.get(applicationContext)
      val prefs = getSharedPreferences(TileClicks.PREFS_NAME, Context.MODE_PRIVATE)
      TileClicks(link, prefs).handle(requestParams.currentState)
      // A Tile started cold only sees the initial NotConnected, so wait briefly for the first Connected.
      val state = withTimeoutOrNull(CONNECT_WAIT_MS) { link.state.first { it is LinkState.Connected } } ?: link.state.value
      TileBuilders.Tile.Builder()
        .setResourcesVersion(RESOURCES_VERSION)
        .setFreshnessIntervalMillis(0)
        .setTileTimeline(Timeline.fromLayoutElement(tileLayout(state, System.currentTimeMillis())))
        .build()
    }

  override fun onTileResourcesRequest(
    requestParams: RequestBuilders.ResourcesRequest
  ): ListenableFuture<ResourceBuilders.Resources> =
    Futures.immediateFuture(tileResources(RESOURCES_VERSION))

  override fun onDestroy() {
    serviceScope.cancel()
    super.onDestroy()
  }

  private companion object {
    const val RESOURCES_VERSION = "2"
    const val CONNECT_WAIT_MS = 1_500L
  }
}
