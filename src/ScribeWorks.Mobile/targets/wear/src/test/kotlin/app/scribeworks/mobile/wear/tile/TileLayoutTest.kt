package app.scribeworks.mobile.wear.tile

import androidx.wear.protolayout.ActionBuilders
import androidx.wear.protolayout.LayoutElementBuilders
import androidx.wear.protolayout.LayoutElementBuilders.LayoutElement
import androidx.wear.protolayout.ModifiersBuilders
import androidx.wear.protolayout.expression.DynamicBuilders
import app.scribeworks.mobile.wear.LinkState
import app.scribeworks.mobile.wear.WatchState
import app.scribeworks.mobile.wear.WatchText
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

private fun walk(element: LayoutElement): List<LayoutElement> =
  listOf(element) +
    when (element) {
      is LayoutElementBuilders.Column -> element.contents.flatMap(::walk)
      is LayoutElementBuilders.Row -> element.contents.flatMap(::walk)
      is LayoutElementBuilders.Box -> element.contents.flatMap(::walk)
      else -> emptyList()
    }

private fun modifiersOf(element: LayoutElement): ModifiersBuilders.Modifiers? =
  when (element) {
    is LayoutElementBuilders.Column -> element.modifiers
    is LayoutElementBuilders.Row -> element.modifiers
    is LayoutElementBuilders.Box -> element.modifiers
    is LayoutElementBuilders.Text -> element.modifiers
    else -> null
  }

fun clickables(layout: LayoutElement): List<ModifiersBuilders.Clickable> =
  walk(layout).mapNotNull { modifiersOf(it)?.clickable }.filter { it.id.isNotEmpty() }

private fun texts(layout: LayoutElement): List<String> =
  walk(layout).filterIsInstance<LayoutElementBuilders.Text>().map { it.text!!.value }

private fun descriptions(layout: LayoutElement): List<String> =
  walk(layout).mapNotNull { modifiersOf(it)?.semantics?.contentDescription?.value }

private fun counter(): () -> String {
  var n = 0
  return { "nonce-${n++}" }
}

private fun connected(phase: String, bookmarks: Int = 2) =
  LinkState.Connected(WatchState(phase, "rec-1", 34_000, 1_000_000, bookmarks))

class TileLayoutTest {
  @Test
  fun recordingHasPauseBookmarkStop() {
    val layout = tileLayout(connected("recording"), 1_000_000, counter())
    assertEquals(listOf("pause", "bookmark", "stop"), clickables(layout).map { it.id })
  }

  @Test
  fun pausedHasResumeBookmarkStop() {
    val layout = tileLayout(connected("paused"), 1_000_000, counter())
    assertEquals(listOf("resume", "bookmark", "stop"), clickables(layout).map { it.id })
  }

  @Test
  fun idleAndNotConnectedHaveNoClickables() {
    assertTrue(clickables(tileLayout(connected("idle", 0), 0, counter())).isEmpty())
    assertTrue(clickables(tileLayout(LinkState.NotConnected, 0, counter())).isEmpty())
  }

  @Test
  fun everyButtonHasItsOwnNonceAndTheRecordingId() {
    val layout = tileLayout(connected("recording"), 1_000_000, counter())
    val states = clickables(layout).map { (it.onClick as ActionBuilders.LoadAction).requestState!!.keyToValueMapping }
    val nonces = states.map { it[TileKeys.TAP]!!.stringValue }
    assertEquals(3, nonces.toSet().size)
    assertEquals(listOf("rec-1", "rec-1", "rec-1"), states.map { it[TileKeys.REC]!!.stringValue })
  }

  // Put a button label back as visible text and the second assertion fails.
  @Test
  fun onlyWatchTextAndFixedStringsAppear() {
    val allowed = TileText.FIXED + WatchText.title(WatchState("recording", "", 0, 0, 0)) + "Paused" + "Not recording"
    for (state in listOf(connected("recording"), connected("paused"), connected("idle", 0), LinkState.NotConnected)) {
      val layout = tileLayout(state, 1_000_000, counter())
      val extra = texts(layout).filter { it !in allowed && it != WatchText.time(34_000) && it != WatchText.bookmarks(2) }
      assertTrue("unexpected visible text $extra for $state", extra.isEmpty())
      assertTrue("button names are content descriptions only", texts(layout).none { it in TileText.BUTTON_NAMES })
      val unknownDescriptions = descriptions(layout).filter { it !in TileText.BUTTON_NAMES }
      assertTrue("unexpected description $unknownDescriptions for $state", unknownDescriptions.isEmpty())
    }
  }

  @Test
  fun buttonsAreIconsNamedByContentDescription() {
    val layout = tileLayout(connected("recording"), 1_000_000, counter())
    val images = walk(layout).filterIsInstance<LayoutElementBuilders.Image>().map { it.resourceId!!.value }
    assertEquals(listOf(TileIcons.PAUSE, TileIcons.BOOKMARK, TileIcons.STOP), images)
    assertEquals(listOf("Pause", "Bookmark", "Stop"), descriptions(layout))
    val paused = walk(tileLayout(connected("paused"), 1_000_000, counter())).filterIsInstance<LayoutElementBuilders.Image>()
    assertEquals(TileIcons.RESUME, paused.first().resourceId!!.value)
  }

  @Test
  fun everyIconIdHasADrawable() {
    assertEquals(setOf(TileIcons.PAUSE, TileIcons.RESUME, TileIcons.BOOKMARK, TileIcons.STOP), TileIcons.DRAWABLES.keys)
    assertEquals(TileIcons.DRAWABLES.keys, tileResources("1").idToImageMapping.keys)
  }

  @Test
  fun recordingTimeIsDynamicAndPausedTimeIsFrozen() {
    val recording = walk(tileLayout(connected("recording"), 1_000_000, counter())).filterIsInstance<LayoutElementBuilders.Text>()
    assertNotNull(recording.first { it.text!!.dynamicValue != null })
    val paused = walk(tileLayout(connected("paused"), 0, counter())).filterIsInstance<LayoutElementBuilders.Text>()
    assertTrue(paused.all { it.text!!.dynamicValue == null })
    assertTrue(paused.any { it.text!!.value == "0:34" })
  }

  private fun dynamicTimeBytes(sentAtMs: Long, nowMs: Long): ByteArray {
    val state = LinkState.Connected(WatchState("recording", "rec-1", 34_000, sentAtMs, 0))
    val text = walk(tileLayout(state, nowMs, counter())).filterIsInstance<LayoutElementBuilders.Text>().first { it.text!!.dynamicValue != null }
    return text.text!!.dynamicValue!!.toDynamicStringByteArray()
  }

  // Compute the base from sentAtMs alone and the clock-behind assertions fail.
  @Test
  fun timerBaseNeverShowsLessThanElapsedWhenTheWatchClockIsBehind() {
    val state = WatchState("recording", "rec-1", 34_000, 2_000_000, 0)
    assertEquals("watch clock in step: base = sentAt - elapsed", 1_966_000, timerBaseMs(state, 2_000_000))
    assertEquals("watch clock behind: base = now - elapsed", 966_000, timerBaseMs(state, 1_000_000))
    assertEquals("watch clock ahead: base = sentAt - elapsed", 1_966_000, timerBaseMs(state, 5_000_000))
  }

  @Test
  fun theLayoutsDynamicTimeUsesTheClampedBase() {
    assertTrue(
      "sentAt ahead of now builds from the now-based base",
      dynamicTimeBytes(2_000_000, 1_000_000).contentEquals(dynamicTime(966_000).toDynamicStringByteArray()),
    )
    assertTrue(
      "sentAt behind now builds from the sentAt-based base",
      dynamicTimeBytes(1_000_000, 2_000_000).contentEquals(dynamicTime(966_000).toDynamicStringByteArray()),
    )
    assertTrue(
      "a different base gives a different expression",
      !dynamicTimeBytes(2_000_000, 5_000_000).contentEquals(dynamicTime(966_000).toDynamicStringByteArray()),
    )
  }

  @Test
  fun dynamicTimeHasAnHourBranchAndTheStaticTextMatchesWatchText() {
    val bytes = dynamicTime(0).toDynamicStringByteArray()
    val noHours = LinkState.Connected(WatchState("recording", "rec-1", 75 * 60_000L + 3_000, 1_000_000, 0))
    val text = walk(tileLayout(noHours, 1_000_000, counter())).filterIsInstance<LayoutElementBuilders.Text>().first { it.text!!.dynamicValue != null }
    assertEquals("the static text over an hour is h:mm:ss", "1:15:03", text.text!!.value)
    assertTrue("the expression is a conditional concat, not just minutes:seconds", bytes.size > dynamicMinutesOnly().size)
  }

  private fun contains(haystack: ByteArray, needle: ByteArray): Boolean =
    (0..haystack.size - needle.size).any { i -> needle.indices.all { haystack[i + it] == needle[it] } }

  // Use getHoursPart() for the hour field and the first assertion fails: it wraps at 24 h, so a 24-hour recording reads 0:00.
  @Test
  fun hourFieldCountsTotalHoursAndDoesNotWrapAt24() {
    val elapsed = DynamicBuilders.DynamicInstant.withSecondsPrecision(java.time.Instant.ofEpochMilli(0))
      .durationUntil(DynamicBuilders.DynamicInstant.platformTimeWithSecondsPrecision())
    val bytes = dynamicTime(0).toDynamicStringByteArray()
    assertTrue("hours come from toIntHours", contains(bytes, elapsed.toIntHours().toDynamicInt32ByteArray()))
    assertTrue("hours are not the wrapping hours part", !contains(bytes, elapsed.getHoursPart().toDynamicInt32ByteArray()))
  }

  private fun dynamicMinutesOnly(): ByteArray {
    val elapsed = DynamicBuilders.DynamicInstant.withSecondsPrecision(java.time.Instant.ofEpochMilli(0))
      .durationUntil(DynamicBuilders.DynamicInstant.platformTimeWithSecondsPrecision())
    return elapsed.toIntMinutes().format().concat(DynamicBuilders.DynamicString.constant(":")).toDynamicStringByteArray()
  }

  @Test
  fun idleAndNotConnectedSayWhy() {
    assertTrue(TileText.NOT_RECORDING_HINT in texts(tileLayout(connected("idle", 0), 0, counter())))
    assertTrue(TileText.NOT_CONNECTED in texts(tileLayout(LinkState.NotConnected, 0, counter())))
  }
}
