package app.scribeworks.mobile.wear.tile

import androidx.wear.protolayout.ActionBuilders
import androidx.wear.protolayout.LayoutElementBuilders
import androidx.wear.protolayout.LayoutElementBuilders.LayoutElement
import androidx.wear.protolayout.ModifiersBuilders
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

private fun allClickables(layout: LayoutElement): List<ModifiersBuilders.Clickable> =
  walk(layout).mapNotNull { modifiersOf(it)?.clickable }.filter { it.id.isNotEmpty() }

/** The buttons: clickables that send a request to the service. The time's launch clickable is `launchClickables`. */
fun clickables(layout: LayoutElement): List<ModifiersBuilders.Clickable> =
  allClickables(layout).filter { it.onClick is ActionBuilders.LoadAction }

private fun launchClickables(layout: LayoutElement): List<ModifiersBuilders.Clickable> =
  allClickables(layout).filter { it.onClick is ActionBuilders.LaunchAction }

private fun images(layout: LayoutElement): List<LayoutElementBuilders.Image> = walk(layout).filterIsInstance<LayoutElementBuilders.Image>()

/** The 8 dp red dot before "Recording": signal-coloured, not a button, and not the larger app icon tile that shares the colour. */
private fun hasDot(layout: LayoutElement): Boolean =
  walk(layout).filterIsInstance<LayoutElementBuilders.Box>().any {
    it.modifiers?.background?.color?.argb == 0xFFF0643F.toInt() &&
      it.modifiers?.clickable == null &&
      it.modifiers?.semantics == null &&
      (it.width as? androidx.wear.protolayout.DimensionBuilders.DpProp)?.value == 8f
  }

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
      assertTrue("button names are content descriptions only, except the Stop label", texts(layout).none { it in TileText.BUTTON_NAMES - TileText.STOP })
      val unknownDescriptions = descriptions(layout).filter { it !in TileText.BUTTON_NAMES }
      assertTrue("unexpected description $unknownDescriptions for $state", unknownDescriptions.isEmpty())
    }
  }

  @Test
  fun buttonsAreIconsNamedByContentDescription() {
    val layout = tileLayout(connected("recording"), 1_000_000, counter())
    val images = walk(layout).filterIsInstance<LayoutElementBuilders.Image>().map { it.resourceId!!.value }
    // The first image is the bookmark icon beside the count (W7); the rest are the buttons.
    assertEquals(listOf(TileIcons.BOOKMARK, TileIcons.PAUSE, TileIcons.BOOKMARK, TileIcons.STOP), images)
    assertEquals(listOf("Pause", "Bookmark", "Stop"), descriptions(layout))
    val paused = walk(tileLayout(connected("paused"), 1_000_000, counter())).filterIsInstance<LayoutElementBuilders.Image>()
    assertEquals(TileIcons.RESUME, paused[1].resourceId!!.value)
  }

  @Test
  fun everyIconIdHasADrawable() {
    assertEquals(setOf(TileIcons.PAUSE, TileIcons.RESUME, TileIcons.BOOKMARK, TileIcons.STOP, TileIcons.PHONE, TileIcons.APP), TileIcons.DRAWABLES.keys)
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

  // Compute the base from sentAtMs alone and the clock-behind assertions fail.
  @Test
  fun timerBaseNeverShowsLessThanElapsedWhenTheWatchClockIsBehind() {
    val state = WatchState("recording", "rec-1", 34_000, 2_000_000, 0)
    assertEquals("watch clock in step: base = sentAt - elapsed", 1_966_000, timerBaseMs(state, 2_000_000))
    assertEquals("watch clock behind: base = now - elapsed", 966_000, timerBaseMs(state, 1_000_000))
    assertEquals("watch clock ahead: base = sentAt - elapsed", 1_966_000, timerBaseMs(state, 5_000_000))
  }

  @Test
  fun timerBaseIsTheClampedInstantMinusElapsed() {
    // The layout builds its dynamic time from timerBaseMs (see runningTime), so the pure function carries the clamp.
    val state = WatchState("recording", "rec-1", 34_000, 1_000_000, 0)
    assertEquals(966_000, timerBaseMs(state, 2_000_000)) // sentAt behind now
    assertEquals(0, timerBaseMs(state, 34_000)) // now behind sentAt: min(now, sentAt) - elapsed
  }

  @Test
  fun theStaticTextOverAnHourMatchesWatchText() {
    val noHours = LinkState.Connected(WatchState("recording", "rec-1", 75 * 60_000L + 3_000, 1_000_000, 0))
    val text = walk(tileLayout(noHours, 1_000_000, counter())).filterIsInstance<LayoutElementBuilders.Text>().first { it.text!!.dynamicValue != null }
    assertEquals("the static text over an hour is h:mm:ss", "1:15:03", text.text!!.value)
  }

  @Test
  fun idleAndNotConnectedSayWhy() {
    assertTrue(TileText.NOT_RECORDING_HINT in texts(tileLayout(connected("idle", 0), 0, counter())))
    assertTrue(TileText.NOT_CONNECTED in texts(tileLayout(LinkState.NotConnected, 0, counter())))
  }

  @Test
  fun showsTheAppNameInEveryState() {
    for (state in listOf(connected("recording"), connected("paused"), connected("idle", 0), LinkState.NotConnected)) {
      assertTrue("app name missing for $state", TileText.APP_NAME in texts(tileLayout(state, 1_000_000, counter())))
    }
  }

  @Test
  fun theRedDotShowsOnlyWhileRecording() {
    assertTrue(hasDot(tileLayout(connected("recording"), 1_000_000, counter())))
    assertTrue(!hasDot(tileLayout(connected("paused"), 1_000_000, counter())))
    assertTrue(!hasDot(tileLayout(connected("idle", 0), 0, counter())))
    assertTrue(!hasDot(tileLayout(LinkState.NotConnected, 0, counter())))
  }

  @Test
  fun theBookmarkIconSitsBesideTheCount() {
    val layout = tileLayout(connected("recording"), 1_000_000, counter())
    val row = walk(layout).filterIsInstance<LayoutElementBuilders.Row>().first { r -> r.contents.any { it is LayoutElementBuilders.Image } && r.contents.any { it is LayoutElementBuilders.Text } }
    assertEquals(TileIcons.BOOKMARK, (row.contents.first() as LayoutElementBuilders.Image).resourceId!!.value)
    assertEquals(WatchText.bookmarks(2), row.contents.filterIsInstance<LayoutElementBuilders.Text>().single().text!!.value)
    assertEquals(3, images(tileLayout(connected("recording", 0), 1_000_000, counter())).size)
  }

  @Test
  fun tappingTheTimeOpensMainActivity() {
    for (phase in listOf("recording", "paused")) {
      val layout = tileLayout(connected(phase), 1_000_000, counter())
      val launch = launchClickables(layout).single()
      assertEquals(OPEN_APP_ID, launch.id)
      val activity = (launch.onClick as ActionBuilders.LaunchAction).androidActivity!!
      assertEquals("app.scribeworks.mobile.wear.MainActivity", activity.className)
      assertEquals("app.scribeworks.mobile", activity.packageName)
      val box = walk(layout).filterIsInstance<LayoutElementBuilders.Box>().first { it.modifiers?.clickable?.id == OPEN_APP_ID }
      val time = box.contents.single() as LayoutElementBuilders.Text
      assertTrue(time.text!!.value.contains(":"))
    }
    assertTrue(launchClickables(tileLayout(connected("idle", 0), 0, counter())).isEmpty())
  }
}
