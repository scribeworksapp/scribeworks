package app.scribeworks.mobile.wear.tile

import androidx.wear.protolayout.ActionBuilders
import androidx.wear.protolayout.ColorBuilders.argb
import androidx.wear.protolayout.DimensionBuilders.dp
import androidx.wear.protolayout.DimensionBuilders.expand
import androidx.wear.protolayout.DimensionBuilders.sp
import androidx.wear.protolayout.DimensionBuilders.wrap
import androidx.wear.protolayout.LayoutElementBuilders
import androidx.wear.protolayout.LayoutElementBuilders.Box
import androidx.wear.protolayout.LayoutElementBuilders.Column
import androidx.wear.protolayout.LayoutElementBuilders.FontStyle
import androidx.wear.protolayout.LayoutElementBuilders.LayoutElement
import androidx.wear.protolayout.LayoutElementBuilders.Row
import androidx.wear.protolayout.LayoutElementBuilders.Text
import androidx.wear.protolayout.ModifiersBuilders
import androidx.wear.protolayout.ResourceBuilders
import androidx.wear.protolayout.StateBuilders
import androidx.wear.protolayout.TypeBuilders.StringLayoutConstraint
import androidx.wear.protolayout.TypeBuilders.StringProp
import androidx.wear.protolayout.expression.AppDataKey
import androidx.wear.protolayout.expression.DynamicBuilders.DynamicInstant
import androidx.wear.protolayout.expression.DynamicBuilders.DynamicInt32
import androidx.wear.protolayout.expression.DynamicBuilders.DynamicString
import androidx.wear.protolayout.expression.DynamicDataBuilders.DynamicDataValue
import app.scribeworks.mobile.wear.LinkState
import app.scribeworks.mobile.wear.MainActivity
import app.scribeworks.mobile.wear.R
import app.scribeworks.mobile.wear.WatchState
import app.scribeworks.mobile.wear.WatchText
import java.time.Instant
import java.util.UUID

/** The request state a Tile button carries: a nonce made for one rendered layout, and the recording it acts on. */
object TileKeys {
  val TAP = AppDataKey<DynamicString>("tap")
  val REC = AppDataKey<DynamicString>("rec")
}

/** The words the Tile adds to `WatchText` (SCR-562 D3, D11). Buttons are icons; their names are content descriptions only. */
object TileText {
  const val APP_NAME = "ScribeWorks"
  const val NOT_RECORDING_HINT = "Start on your phone"
  const val NOT_CONNECTED = "Phone not connected"
  const val PAUSE = "Pause"
  const val RESUME = "Resume"
  const val BOOKMARK = "Bookmark"
  const val STOP = "Stop"

  /** Every visible string a layout may hold apart from `WatchText` output. */
  val FIXED = setOf(APP_NAME, NOT_RECORDING_HINT, NOT_CONNECTED)

  /** What a screen reader says for each button; never drawn. */
  val BUTTON_NAMES = setOf(PAUSE, RESUME, BOOKMARK, STOP)
}

/** Image resource ids of the button icons: `iconResources` maps each to its drawable for `onTileResourcesRequest`. */
object TileIcons {
  const val PAUSE = "tile_ic_pause"
  const val RESUME = "tile_ic_resume"
  const val BOOKMARK = "tile_ic_bookmark"
  const val STOP = "tile_ic_stop"

  val DRAWABLES =
    mapOf(
      PAUSE to R.drawable.tile_ic_pause,
      RESUME to R.drawable.tile_ic_resume,
      BOOKMARK to R.drawable.tile_ic_bookmark,
      STOP to R.drawable.tile_ic_stop,
    )
}

/** The Tile's resources: one image per button icon. */
fun tileResources(version: String): ResourceBuilders.Resources {
  val builder = ResourceBuilders.Resources.Builder().setVersion(version)
  for ((id, drawable) in TileIcons.DRAWABLES) {
    builder.addIdToImageMapping(
      id,
      ResourceBuilders.ImageResource.Builder()
        .setAndroidResourceByResId(ResourceBuilders.AndroidImageResourceByResId.Builder().setResourceId(drawable).build())
        .build(),
    )
  }
  return builder.build()
}

private const val INK = 0xFFF3EEE7.toInt()
private const val INK_MUTED = 0xFFA89F95.toInt()
private const val BUTTON = 0xFF2B2623.toInt()
private const val SIGNAL = 0xFFF0643F.toInt()
private const val SIGNAL_INK = 0xFF1A0D08.toInt()

private fun style(sizeSp: Float, color: Int, weight: Int = LayoutElementBuilders.FONT_WEIGHT_NORMAL): FontStyle =
  FontStyle.Builder().setSize(sp(sizeSp)).setColor(argb(color)).setWeight(weight).build()

private fun label(text: String, sizeSp: Float, color: Int, weight: Int = LayoutElementBuilders.FONT_WEIGHT_NORMAL) =
  Text.Builder().setText(text).setFontStyle(style(sizeSp, color, weight)).setMaxLines(1).build()

/** The instant the timer started on the watch's clock: never later than `nowMs - elapsedMs`, so a slow watch clock can't show less than `elapsedMs`. */
internal fun timerBaseMs(state: WatchState, nowMs: Long): Long = minOf(nowMs, state.sentAtMs) - state.elapsedMs

/** The dynamic time text, as `WatchText.time` writes it: "m:ss", or "h:mm:ss" from the first hour. */
internal fun dynamicTime(baseMs: Long): DynamicString {
  val base = DynamicInstant.withSecondsPrecision(Instant.ofEpochMilli(baseMs))
  val elapsed = base.durationUntil(DynamicInstant.platformTimeWithSecondsPrecision())
  val twoDigits = DynamicInt32.IntFormatter.Builder().setMinIntegerDigits(2).build()
  // toIntHours(), not getHoursPart(): the latter wraps at 24 h. The 24 h display is a device check (docs/watch-remote.md).
  val hours = elapsed.toIntHours()
  val minutes = elapsed.getMinutesPart()
  val hasHours = hours.gt(0)
  val hoursPrefix = DynamicString.onCondition(hasHours).use(hours.format().concat(DynamicString.constant(":"))).elseUse("")
  val minutesText = DynamicString.onCondition(hasHours).use(minutes.format(twoDigits)).elseUse(minutes.format())
  return hoursPrefix.concat(minutesText).concat(DynamicString.constant(":")).concat(elapsed.getSecondsPart().format(twoDigits))
}

/** The elapsed time, ticking on the watch with no Tile refresh. The static text is what a renderer without dynamic support shows. */
private fun runningTime(state: WatchState, nowMs: Long): Text =
  Text.Builder()
    .setText(StringProp.Builder(WatchText.time(state.elapsedMs)).setDynamicValue(dynamicTime(timerBaseMs(state, nowMs))).build())
    .setLayoutConstraintsForDynamicText(StringLayoutConstraint.Builder("00:00:00").build())
    .setFontStyle(style(34f, INK, LayoutElementBuilders.FONT_WEIGHT_BOLD))
    .setMaxLines(1)
    .build()

/** Id of the clickable on the time: it opens the app (W7: "Tapping the time opens W1"). Not a button, so it has no nonce. */
const val OPEN_APP_ID = "open"

/** The applicationId the phone and watch share; the activity lives in the wear namespace. */
private const val APP_PACKAGE = "app.scribeworks.mobile"

/** The time, wrapped so a tap on it opens the watch app. */
private fun opensApp(time: LayoutElement): LayoutElement {
  val launch =
    ActionBuilders.LaunchAction.Builder()
      .setAndroidActivity(
        ActionBuilders.AndroidActivity.Builder().setPackageName(APP_PACKAGE).setClassName(MainActivity::class.java.name).build()
      )
      .build()
  return Box.Builder()
    .setWidth(wrap())
    .setHeight(wrap())
    .setModifiers(
      ModifiersBuilders.Modifiers.Builder()
        .setClickable(ModifiersBuilders.Clickable.Builder().setId(OPEN_APP_ID).setOnClick(launch).build())
        .build()
    )
    .addContent(time)
    .build()
}

/** The red dot before "Recording" (W7). Decorative, so it has no description. */
private fun recordingDot(): LayoutElement =
  Box.Builder()
    .setWidth(dp(8f))
    .setHeight(dp(8f))
    .setModifiers(
      ModifiersBuilders.Modifiers.Builder()
        .setBackground(
          ModifiersBuilders.Background.Builder()
            .setColor(argb(SIGNAL))
            .setCorner(ModifiersBuilders.Corner.Builder().setRadius(dp(4f)).build())
            .build()
        )
        .build()
    )
    .build()

private fun gap(width: Float): LayoutElement = LayoutElementBuilders.Spacer.Builder().setWidth(dp(width)).build()

/** The bookmark icon beside the count (W7). */
private fun bookmarkCount(text: String): LayoutElement =
  Row.Builder()
    .setVerticalAlignment(LayoutElementBuilders.VERTICAL_ALIGN_CENTER)
    .addContent(
      LayoutElementBuilders.Image.Builder()
        .setResourceId(TileIcons.BOOKMARK)
        .setWidth(dp(12f))
        .setHeight(dp(12f))
        .setColorFilter(LayoutElementBuilders.ColorFilter.Builder().setTint(argb(INK_MUTED)).build())
        .build()
    )
    .addContent(gap(4f))
    .addContent(label(text, 12f, INK_MUTED))
    .build()

private fun button(id: String, name: String, icon: String, recordingId: String, nonce: String, filled: Boolean): LayoutElement {
  val requestState =
    StateBuilders.State.Builder()
      .addKeyToValueMapping(TileKeys.TAP, DynamicDataValue.fromString(nonce))
      .addKeyToValueMapping(TileKeys.REC, DynamicDataValue.fromString(recordingId))
      .build()
  val clickable =
    ModifiersBuilders.Clickable.Builder()
      .setId(id)
      .setOnClick(ActionBuilders.LoadAction.Builder().setRequestState(requestState).build())
      .build()
  val modifiers =
    ModifiersBuilders.Modifiers.Builder()
      .setClickable(clickable)
      .setSemantics(ModifiersBuilders.Semantics.Builder().setContentDescription(name).build())
      .setBackground(
        ModifiersBuilders.Background.Builder()
          .setColor(argb(if (filled) SIGNAL else BUTTON))
          .setCorner(ModifiersBuilders.Corner.Builder().setRadius(dp(20f)).build())
          .build()
      )
      .setPadding(ModifiersBuilders.Padding.Builder().setAll(dp(6f)).build())
      .build()
  return Box.Builder()
    .setWidth(expand())
    .setHeight(dp(40f))
    .setHorizontalAlignment(LayoutElementBuilders.HORIZONTAL_ALIGN_CENTER)
    .setVerticalAlignment(LayoutElementBuilders.VERTICAL_ALIGN_CENTER)
    .setModifiers(modifiers)
    .addContent(
      LayoutElementBuilders.Image.Builder()
        .setResourceId(icon)
        .setWidth(dp(20f))
        .setHeight(dp(20f))
        .setColorFilter(
          LayoutElementBuilders.ColorFilter.Builder().setTint(argb(if (filled) SIGNAL_INK else INK)).build()
        )
        .build()
    )
    .build()
}

/**
 * W7 and W8. `nonce` is called once per button: the click handler acts on each nonce at most once. Stop acts at once
 * (D13). Idle and not connected have no button.
 */
fun tileLayout(state: LinkState, nowMs: Long, nonce: () -> String = { UUID.randomUUID().toString() }): LayoutElement {
  val column = Column.Builder().setWidth(expand()).setHeight(wrap())
  column.setHorizontalAlignment(LayoutElementBuilders.HORIZONTAL_ALIGN_CENTER)
  val root = { content: Column ->
    Box.Builder()
      .setWidth(expand())
      .setHeight(expand())
      .setHorizontalAlignment(LayoutElementBuilders.HORIZONTAL_ALIGN_CENTER)
      .setVerticalAlignment(LayoutElementBuilders.VERTICAL_ALIGN_CENTER)
      .setModifiers(ModifiersBuilders.Modifiers.Builder().setPadding(ModifiersBuilders.Padding.Builder().setAll(dp(14f)).build()).build())
      .addContent(content)
      .build()
  }
  if (state !is LinkState.Connected) {
    column.addContent(label(TileText.APP_NAME, 12f, INK_MUTED))
    column.addContent(label(TileText.NOT_CONNECTED, 16f, INK_MUTED))
    return root(column.build())
  }
  val watch = state.state
  if (watch.phase != "recording" && watch.phase != "paused") {
    column.addContent(label(TileText.APP_NAME, 12f, INK_MUTED))
    column.addContent(label(WatchText.title(watch), 18f, INK, LayoutElementBuilders.FONT_WEIGHT_BOLD))
    column.addContent(label(TileText.NOT_RECORDING_HINT, 14f, INK_MUTED))
    return root(column.build())
  }
  val recording = watch.phase == "recording"
  column.addContent(label(TileText.APP_NAME, 12f, INK_MUTED))
  val title = label(WatchText.title(watch), 14f, if (recording) SIGNAL else INK_MUTED)
  column.addContent(
    if (recording) Row.Builder().setVerticalAlignment(LayoutElementBuilders.VERTICAL_ALIGN_CENTER).addContent(recordingDot()).addContent(gap(6f)).addContent(title).build()
    else title
  )
  column.addContent(
    opensApp(if (recording) runningTime(watch, nowMs) else label(WatchText.time(watch.elapsedMs), 34f, INK, LayoutElementBuilders.FONT_WEIGHT_BOLD))
  )
  val bookmarks = WatchText.bookmarks(watch.bookmarkCount)
  if (bookmarks.isNotEmpty()) column.addContent(bookmarkCount(bookmarks))
  val first = if (recording) "pause" else "resume"
  val firstName = if (recording) TileText.PAUSE else TileText.RESUME
  val firstIcon = if (recording) TileIcons.PAUSE else TileIcons.RESUME
  column.addContent(
    Row.Builder()
      .setWidth(expand())
      .addContent(button(first, firstName, firstIcon, watch.recordingId, nonce(), filled = false))
      .addContent(button("bookmark", TileText.BOOKMARK, TileIcons.BOOKMARK, watch.recordingId, nonce(), filled = false))
      .build()
  )
  column.addContent(button("stop", TileText.STOP, TileIcons.STOP, watch.recordingId, nonce(), filled = true))
  return root(column.build())
}
