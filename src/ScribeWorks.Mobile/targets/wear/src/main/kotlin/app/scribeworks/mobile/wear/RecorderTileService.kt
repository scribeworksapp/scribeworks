package app.scribeworks.mobile.wear

import androidx.wear.protolayout.ColorBuilders.argb
import androidx.wear.protolayout.LayoutElementBuilders
import androidx.wear.protolayout.ResourceBuilders
import androidx.wear.protolayout.TimelineBuilders.Timeline
import androidx.wear.protolayout.DimensionBuilders.sp
import androidx.wear.tiles.RequestBuilders
import androidx.wear.tiles.TileBuilders
import androidx.wear.tiles.TileService
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture

class RecorderTileService : TileService() {
  // TODO: draw the recording Tile with its three buttons.
  override fun onTileRequest(requestParams: RequestBuilders.TileRequest): ListenableFuture<TileBuilders.Tile> {
    val text =
      LayoutElementBuilders.Text.Builder()
        .setText("ScribeWorks")
        .setFontStyle(
          LayoutElementBuilders.FontStyle.Builder().setSize(sp(16f)).setColor(argb(0xFFF3EEE7.toInt())).build()
        )
        .build()
    val tile =
      TileBuilders.Tile.Builder()
        .setResourcesVersion(RESOURCES_VERSION)
        .setTileTimeline(Timeline.fromLayoutElement(text))
        .build()
    return Futures.immediateFuture(tile)
  }

  override fun onTileResourcesRequest(
    requestParams: RequestBuilders.ResourcesRequest
  ): ListenableFuture<ResourceBuilders.Resources> =
    Futures.immediateFuture(ResourceBuilders.Resources.Builder().setVersion(RESOURCES_VERSION).build())

  private companion object {
    const val RESOURCES_VERSION = "1"
  }
}
