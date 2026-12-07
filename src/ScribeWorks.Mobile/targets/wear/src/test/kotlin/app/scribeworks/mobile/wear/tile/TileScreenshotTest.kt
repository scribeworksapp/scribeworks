package app.scribeworks.mobile.wear.tile

import android.app.Activity
import android.graphics.Color
import android.os.Looper
import android.view.View
import android.widget.FrameLayout
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.wear.protolayout.LayoutElementBuilders
import androidx.wear.tiles.renderer.TileRenderer
import app.scribeworks.mobile.wear.LinkState
import app.scribeworks.mobile.wear.WatchState
import com.github.takahirom.roborazzi.captureRoboImage
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Screenshots of the Tile (SCR-796): the layout inflated by the Tiles renderer, as the watch draws it. W7 is recording
 * (plus paused), W8 is not recording (plus phone not connected). The PNGs go to the wear-screenshots CI artifact; nothing
 * compares them, they are for looking at next to design/scr-562-watch-remote/png.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w192dp-h192dp-round-xhdpi")
class TileScreenshotTest {
  private fun shoot(state: LinkState, name: String) {
    val activity = Robolectric.buildActivity(Activity::class.java).setup().get()
    val density = activity.resources.displayMetrics.density
    val side = (192 * density).toInt()
    val parent = FrameLayout(activity).apply { setBackgroundColor(Color.BLACK) }
    activity.setContentView(parent, FrameLayout.LayoutParams(side, side))
    val renderer =
      try {
        TileRenderer(activity, { it.run() }, { })
      } catch (t: Throwable) {
        writeDiagnostics("tile-renderer-error-$name", generateSequence(t) { it.cause }.joinToString("\n") { "$it" } + "\n" + t.stackTraceToString())
        throw t
      }
    val now = System.currentTimeMillis()
    val future =
      renderer.inflateAsync(
        LayoutElementBuilders.Layout.fromLayoutElement(tileLayout(state, now)),
        tileResources("1"),
        parent,
      )
    repeat(5) { shadowOf(Looper.getMainLooper()).idle() }
    val view: View = future.get()
    parent.measure(View.MeasureSpec.makeMeasureSpec(side, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(side, View.MeasureSpec.EXACTLY))
    parent.layout(0, 0, side, side)
    check(view.parent === parent) { "the renderer did not attach the Tile" }
    parent.captureRoboImage("build/outputs/roborazzi/$name.png")
  }

  private fun writeDiagnostics(name: String, text: String) {
    val dir = java.io.File("build/outputs/roborazzi").apply { mkdirs() }
    java.io.File(dir, "$name.txt").writeText(text)
  }

  // Temporary (SCR-796): which classes of the renderer's runtime classpath are missing, written next to the PNGs.
  @Test
  fun probe_renderer_classpath() {
    val names =
      listOf(
        "androidx.wear.tiles.renderer.TileRenderer",
        "androidx.wear.protolayout.renderer.impl.ProtoLayoutViewInstance",
        "androidx.wear.protolayout.renderer.inflater.ProtoLayoutThemeImpl",
        "androidx.wear.protolayout.renderer.R",
        "androidx.wear.protolayout.renderer.R\$style",
        "androidx.wear.protolayout.renderer.R\$attr",
        "androidx.wear.protolayout.expression.pipeline.StateStore",
        "androidx.wear.protolayout.proto.LayoutElementProto",
        "androidx.wear.protolayout.protobuf.MessageLite",
        "androidx.wear.tiles.proto.TileProto",
        "androidx.concurrent.futures.ResolvableFuture",
        "androidx.collection.ArrayMap",
        "androidx.vectordrawable.graphics.drawable.SeekableAnimatedVectorDrawable",
        "androidx.wear.widget.ArcLayout",
        "com.google.common.util.concurrent.MoreExecutors",
        "com.google.common.util.concurrent.FluentFuture",
        "com.google.errorprone.annotations.FormatMethod",
      )
    val report =
      names.joinToString("\n") { n ->
        try {
          Class.forName(n)
          "OK      $n"
        } catch (t: Throwable) {
          "MISSING $n: $t"
        }
      }
    writeDiagnostics("tile-renderer-classpath", report)
  }

  private fun connected(phase: String) = LinkState.Connected(WatchState(phase, "rec-1", 34_000, System.currentTimeMillis(), 2))

  @Test fun w7_recording() = shoot(connected("recording"), "w7-tile-recording")

  @Test fun w7_paused() = shoot(connected("paused"), "w7-tile-paused")

  @Test fun w8_not_recording() = shoot(connected("idle"), "w8-tile-not-recording")

  @Test fun w8_not_connected() = shoot(LinkState.NotConnected, "w8-tile-not-connected")
}
