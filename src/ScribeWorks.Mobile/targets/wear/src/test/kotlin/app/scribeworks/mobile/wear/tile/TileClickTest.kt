package app.scribeworks.mobile.wear.tile

import android.content.Context
import androidx.test.ext.junit.runners.AndroidJUnit4
import app.scribeworks.mobile.wear.FakePhoneLink
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/** Nobody collects the link's state in these tests: a cold Tile sends through `send` alone. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [34])
class TileClickTest {
  private val link = FakePhoneLink()

  private fun prefs() =
    RuntimeEnvironment.getApplication().getSharedPreferences(TileClicks.PREFS_NAME, Context.MODE_PRIVATE)

  private fun clicks() = TileClicks(link, prefs())

  @Before
  fun clean() {
    prefs().edit().clear().commit()
  }

  @Test
  fun bookmarkClickSendsBookmarkWithTheRecordingIdOnce() = runBlocking {
    clicks().handle("bookmark", "n1", "rec-1")
    assertEquals(listOf("bookmark" to "rec-1"), link.sent)
  }

  // Remove the nonce check in TileClicks and this fails on its assertion: two sends instead of one.
  @Test
  fun sameRequestRedeliveredSendsNothingMore() = runBlocking {
    clicks().handle("stop", "n1", "rec-1")
    clicks().handle("stop", "n1", "rec-1")
    assertEquals("redelivered request must not send again", 1, link.sent.size)
  }

  @Test
  fun redeliveryAfterProcessRestartSendsNothingMore() = runBlocking {
    clicks().handle("pause", "n1", "rec-1")
    val restarted = TileClicks(link, prefs()) // a new instance over the same prefs
    restarted.handle("pause", "n1", "rec-1")
    assertEquals("redelivery after restart must not send again", 1, link.sent.size)
  }

  @Test
  fun olderRequestAfterANewerOneSendsNothing() = runBlocking {
    clicks().handle("bookmark", "n1", "rec-1")
    clicks().handle("stop", "n2", "rec-1")
    clicks().handle("bookmark", "n1", "rec-1") // reordered delivery of the first
    assertEquals(listOf("bookmark" to "rec-1", "stop" to "rec-1"), link.sent)
  }

  @Test
  fun twoTapsBeforeTheRerenderShareANonceAndSendOnce() = runBlocking {
    clicks().handle("bookmark", "n1", "rec-1")
    clicks().handle("bookmark", "n1", "rec-1")
    assertEquals("taps on one layout's button send once", 1, link.sent.size)
  }

  @Test
  fun twoConsecutiveBookmarkTapsFromRerenderedLayoutsSendTwice() = runBlocking {
    clicks().handle("bookmark", "n1", "rec-1")
    clicks().handle("bookmark", "n2", "rec-1")
    assertEquals(listOf("bookmark" to "rec-1", "bookmark" to "rec-1"), link.sent)
  }

  @Test
  fun onlyTheLastSixteenNoncesAreKept() = runBlocking {
    for (i in 1..17) clicks().handle("bookmark", "n$i", "rec-1")
    clicks().handle("bookmark", "n17", "rec-1") // still remembered
    assertEquals(17, link.sent.size)
    clicks().handle("bookmark", "n1", "rec-1") // pushed out by the 17th, so it acts again
    assertEquals(18, link.sent.size)
  }

  @Test
  fun missingNonceUnknownIdOrEmptyRecordingSendsNothing() = runBlocking {
    clicks().handle("bookmark", null, "rec-1")
    clicks().handle("bookmark", "", "rec-1")
    clicks().handle("", "n1", "rec-1")
    clicks().handle("start", "n2", "rec-1")
    clicks().handle("bookmark", "n3", "")
    clicks().handle("bookmark", "n4", null)
    assertEquals(emptyList<Pair<String, String>>(), link.sent)
  }
}
