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
import androidx.wear.protolayout.StateBuilders
import androidx.wear.protolayout.TypeBuilders.StringLayoutConstraint
import androidx.wear.protolayout.TypeBuilders.StringProp
import androidx.wear.protolayout.expression.AppDataKey
import androidx.wear.protolayout.expression.DynamicBuilders.DynamicInstant
import androidx.wear.protolayout.expression.DynamicBuilders.DynamicInt32
import androidx.wear.protolayout.expression.DynamicBuilders.DynamicString
import androidx.wear.protolayout.expression.DynamicDataBuilders.DynamicDataValue
import app.scribeworks.mobile.wear.LinkState
import app.scribeworks.mobile.wear.WatchState
import app.scribeworks.mobile.wear.WatchText
import java.time.Instant
import java.util.UUID

/** The request state a Tile button carries: a nonce made for one rendered layout, and the recording it acts on. */
object TileKeys {
  val TAP = AppDataKey<DynamicString>("tap")
  val REC = AppDataKey<DynamicString>("rec")
}

/** The words the Tile adds to `WatchText` (SCR-562 D3, D11). Button labels double as their content descriptions. */
object TileText {
  const val NOT_RECORDING_HINT = "Start on your phone"
  const val NOT_CONNECTED = "Phone not connected"
  const val PAUSE = "Pause"
  const val RESUME = "Resume"
  const val BOOKMARK = "Bookmark"
  const val STOP = "Stop"

  /** Every string a layout may hold apart from `WatchText` output. */
  val FIXED = setOf(NOT_RECORDING_HINT, NOT_CONNECTED, PAUSE, RESUME, BOOKMARK, STOP)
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

/**
 * The elapsed time as "m:ss" that ticks on the watch from the timer base (the phone's `sentAtMs - elapsedMs`), with no
 * Tile refresh. The static text is what a renderer without dynamic support shows.
 */
private fun runningTime(state: WatchState): Text {
  val base = DynamicInstant.withSecondsPrecision(Instant.ofEpochMilli(state.sentAtMs - state.elapsedMs))
  val elapsed = base.durationUntil(DynamicInstant.platformTimeWithSecondsPrecision())
  val twoDigits = DynamicInt32.IntFormatter.Builder().setMinIntegerDigits(2).build()
  val dynamic =
    elapsed
      .toIntMinutes()
      .format()
      .concat(DynamicString.constant(":"))
      .concat(elapsed.getSecondsPart().format(twoDigits))
  return Text.Builder()
    .setText(StringProp.Builder(WatchText.time(state.elapsedMs)).setDynamicValue(dynamic).build())
    .setLayoutConstraintsForDynamicText(StringLayoutConstraint.Builder("00:00:00").build())
    .setFontStyle(style(34f, INK, LayoutElementBuilders.FONT_WEIGHT_BOLD))
    .setMaxLines(1)
    .build()
}

private fun button(id: String, text: String, recordingId: String, nonce: String, filled: Boolean): LayoutElement {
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
      .setSemantics(ModifiersBuilders.Semantics.Builder().setContentDescription(text).build())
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
    .addContent(label(text, 14f, if (filled) SIGNAL_INK else INK, LayoutElementBuilders.FONT_WEIGHT_MEDIUM))
    .build()
}

/**
 * W7 and W8. Pure: the same state, time and nonces give the same layout. `nonce` is called once per button, so each
 * button of one layout has its own nonce (the click handler acts on each at most once). Recording has Pause,
 * Bookmark and Stop; paused has Resume, Bookmark and Stop; idle and not connected have no button (SCR-562 D2, D3, D11).
 * Stop acts at once (D13). Nothing here is a title, a person or transcript text (D4).
 */
@Suppress("UNUSED_PARAMETER") // The timer base needs no clock: sentAtMs - elapsedMs is the same at any `nowMs`.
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
    column.addContent(label(TileText.NOT_CONNECTED, 16f, INK_MUTED))
    return root(column.build())
  }
  val watch = state.state
  if (watch.phase != "recording" && watch.phase != "paused") {
    column.addContent(label(WatchText.title(watch), 18f, INK, LayoutElementBuilders.FONT_WEIGHT_BOLD))
    column.addContent(label(TileText.NOT_RECORDING_HINT, 14f, INK_MUTED))
    return root(column.build())
  }
  val recording = watch.phase == "recording"
  column.addContent(label(WatchText.title(watch), 14f, if (recording) SIGNAL else INK_MUTED))
  column.addContent(if (recording) runningTime(watch) else label(WatchText.time(watch.elapsedMs), 34f, INK, LayoutElementBuilders.FONT_WEIGHT_BOLD))
  val bookmarks = WatchText.bookmarks(watch.bookmarkCount)
  if (bookmarks.isNotEmpty()) column.addContent(label(bookmarks, 12f, INK_MUTED))
  val first = if (recording) "pause" to TileText.PAUSE else "resume" to TileText.RESUME
  column.addContent(
    Row.Builder()
      .setWidth(expand())
      .addContent(button(first.first, first.second, watch.recordingId, nonce(), filled = false))
      .addContent(button("bookmark", TileText.BOOKMARK, watch.recordingId, nonce(), filled = false))
      .build()
  )
  column.addContent(button("stop", TileText.STOP, watch.recordingId, nonce(), filled = true))
  return root(column.build())
}
