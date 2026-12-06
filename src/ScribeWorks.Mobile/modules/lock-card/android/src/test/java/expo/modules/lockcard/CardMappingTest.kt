package expo.modules.lockcard

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CardMappingTest {
  private val transcribing = CardView("Transcribing 42%", "1 of 2 · then uploads to books.example", 0.42, true, null, null)

  @Test
  fun CardNotifier_MapsPayload() {
    val live = CardMapping.live(transcribing)
    assertEquals("Transcribing 42%", live.title)
    assertEquals("1 of 2 · then uploads to books.example", live.text)
    assertEquals(42, live.progressPercent)
    assertTrue(live.ongoing)
    assertEquals(0L, live.timeoutAfterMs)
    assertNull(live.actionId)

    val waiting = CardView("Waiting for Wi-Fi", "2 to upload", null, false, "use_mobile_data", "Use mobile data")
    val spec = CardMapping.live(waiting)
    assertEquals("Waiting for Wi-Fi", spec.title)
    assertNull("no bar without progress", spec.progressPercent)
    assertFalse(spec.ongoing)
    assertEquals("use_mobile_data", spec.actionId)
    assertEquals("Use mobile data", spec.actionLabel)
  }

  @Test
  fun `the title and text are shown exactly as JS sent them, whatever they contain`() {
    val hot = CardView("Paused · phone hot", "1 of 2 at 42%. Carries on when it cools down.", 0.42, true, null, null)
    assertEquals("Paused · phone hot", CardMapping.live(hot).title)
    assertEquals(hot.text, CardMapping.live(hot).text)
    assertEquals(42, CardMapping.live(hot).progressPercent)
    // Native appends nothing to a title, even with a bar and no percent in the words.
    assertEquals("Transcribing", CardMapping.live(transcribing.copy(title = "Transcribing", text = "1 of 2")).title)
    assertEquals("Transcribing", CardMapping.closing(transcribing.copy(title = "Transcribing"), 5).title)
  }

  @Test
  fun `progress is clamped and rounded`() {
    assertEquals(100, CardMapping.live(transcribing.copy(progress = 1.7)).progressPercent)
    assertEquals(0, CardMapping.live(transcribing.copy(progress = -0.2)).progressPercent)
    assertEquals(13, CardMapping.live(transcribing.copy(progress = 0.125)).progressPercent)
  }

  @Test
  fun `the closing card is never ongoing and times out after the linger`() {
    val closing = CardMapping.closing(transcribing.copy(ongoing = true), 60_000)
    assertFalse(closing.ongoing)
    assertEquals(60_000L, closing.timeoutAfterMs)
    assertEquals(0L, CardMapping.closing(transcribing, 0).timeoutAfterMs)
  }

  @Test
  fun CardNotifier_PublicVersionHasNoCardText() {
    // D1: the card is VISIBILITY_PUBLIC with no separate public version, so the spec carries one set of words, JS's only.
    // Native adds none of its own: the generic cards are the only text Kotlin owns, and none names a recording.
    for (generic in listOf(CardView.SAVING, CardView.RESUMING)) {
      val spec = CardMapping.live(generic)
      assertEquals(generic.title, spec.title)
      assertEquals(generic.text, spec.text)
    }
    assertEquals("Saving…", CardView.SAVING.text)
    assertEquals("Syncing…", CardView.RESUMING.text)
  }
}
