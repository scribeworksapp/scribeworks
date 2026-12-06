package app.scribeworks.mobile.wear.tile

import android.content.Context
import android.content.SharedPreferences
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.wear.protolayout.ActionBuilders
import androidx.wear.protolayout.LayoutElementBuilders.LayoutElement
import androidx.wear.protolayout.StateBuilders
import androidx.wear.protolayout.expression.DynamicBuilders.DynamicString
import androidx.wear.protolayout.expression.DynamicDataBuilders.DynamicDataValue
import app.scribeworks.mobile.wear.FakePhoneLink
import app.scribeworks.mobile.wear.LinkState
import app.scribeworks.mobile.wear.PhoneLink
import app.scribeworks.mobile.wear.SendResult
import app.scribeworks.mobile.wear.WatchState
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

private fun connected(phase: String = "recording") = LinkState.Connected(WatchState(phase, "rec-1", 34_000, 1_000_000, 2))

/** What the Tiles renderer hands the service after a tap: the clicked id, plus the request state of that clickable's LoadAction. */
@Suppress("UNCHECKED_CAST")
private fun tapOn(layout: LayoutElement, id: String): StateBuilders.State {
  val clickable = clickables(layout).first { it.id == id }
  val load = (clickable.onClick as ActionBuilders.LoadAction).requestState!!
  val builder = StateBuilders.State.Builder()
  val values = load.keyToValueMapping
  builder.addKeyToValueMapping(TileKeys.TAP, values[TileKeys.TAP] as DynamicDataValue<DynamicString>)
  builder.addKeyToValueMapping(TileKeys.REC, values[TileKeys.REC] as DynamicDataValue<DynamicString>)
  // The builder can't set lastClickableId (the renderer does), so set it on the proto by reflection.
  val state = builder.build()
  val proto = state.javaClass.getMethod("toProto").invoke(state)
  val protoBuilder = proto.javaClass.getMethod("toBuilder").invoke(proto)
  protoBuilder.javaClass.getMethod("setLastClickableId", String::class.java).invoke(protoBuilder, id)
  val withId = protoBuilder.javaClass.getMethod("build").invoke(protoBuilder)
  return StateBuilders.State::class.java.getMethod("fromProto", withId.javaClass).invoke(null, withId) as StateBuilders.State
}

/** A link whose first `bookmark` send suspends until `release` completes; `entered` completes once it is inside `send`. */
private class GatedLink(private val inner: FakePhoneLink) : PhoneLink by inner {
  val entered = CompletableDeferred<Unit>()
  val release = CompletableDeferred<Unit>()

  override suspend fun send(command: String, recordingId: String): SendResult {
    if (command == "bookmark") {
      entered.complete(Unit)
      release.await()
    }
    return inner.send(command, recordingId)
  }
}

/**
 * Prefs whose first read blocks until a second read starts (or 2 s pass), so two unsynchronised readers both see the
 * old value. With the shared lock the second reader can't start until the first has written, so the wait times out
 * and the second read then sees the new value. Either way the outcome does not depend on timing.
 */
private class GatedPrefs(private val inner: SharedPreferences) : SharedPreferences by inner {
  private val reads = AtomicInteger()
  private val secondRead = CountDownLatch(1)

  override fun getString(key: String?, defValue: String?): String? {
    val value = inner.getString(key, defValue)
    if (reads.incrementAndGet() == 1) secondRead.await(2, TimeUnit.SECONDS) else secondRead.countDown()
    return value
  }
}

/** Prefs whose `commit` fails. */
private class FailingPrefs(private val inner: SharedPreferences) : SharedPreferences by inner {
  override fun edit(): SharedPreferences.Editor {
    val editor = inner.edit()
    return object : SharedPreferences.Editor by editor {
      override fun putString(key: String?, value: String?): SharedPreferences.Editor = this
      override fun commit(): Boolean = false
    }
  }
}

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

  // Remove the "lastClickableId", TAP or REC read in handle(State) and the matching assertion below fails.
  @Test
  fun tapFromTheRenderedLayoutSendsItsIdAndRecordingId() = runBlocking {
    val layout = tileLayout(connected(), 1_000_000, counter())
    clicks().handle(tapOn(layout, "bookmark"))
    assertEquals("the clicked id and the layout's recording id", listOf("bookmark" to "rec-1"), link.sent)
  }

  @Test
  fun tapOnAnotherButtonSendsThatCommand() = runBlocking {
    val layout = tileLayout(connected(), 1_000_000, counter())
    clicks().handle(tapOn(layout, "stop"))
    assertEquals(listOf("stop" to "rec-1"), link.sent)
  }

  @Test
  fun secondTapOnTheSameLayoutIsIgnoredButOneOnTheNextLayoutSends() = runBlocking {
    val first = tileLayout(connected(), 1_000_000, counter())
    clicks().handle(tapOn(first, "bookmark"))
    clicks().handle(tapOn(first, "bookmark")) // before the re-render
    assertEquals("the same layout's button acts once", 1, link.sent.size)
    val second = tileLayout(connected(), 1_000_001) // fresh nonces from the default generator
    clicks().handle(tapOn(second, "bookmark"))
    assertEquals("the re-rendered layout's button acts again", 2, link.sent.size)
  }

  @Test
  fun aRequestWithNoClickedButtonSendsNothing() = runBlocking {
    clicks().handle(StateBuilders.State.Builder().build())
    assertEquals(emptyList<Pair<String, String>>(), link.sent)
  }

  // Remove the process-wide lock (a lock per TileClicks) and this sends twice.
  @Test
  fun concurrentRequestsWithOneNonceThroughSeparateInstancesSendOnce() = runBlocking {
    val shared = GatedPrefs(prefs())
    (1..2).map { async(Dispatchers.IO) { TileClicks(link, shared).handle("bookmark", "n1", "rec-1") } }.awaitAll()
    assertEquals("one nonce, two concurrent deliveries", 1, link.sent.size)
  }

  @Test
  fun concurrentRequestsWithDistinctNoncesBothSendAndBothAreRemembered() = runBlocking {
    val shared = GatedPrefs(prefs())
    listOf("n1", "n2").map { n -> async(Dispatchers.IO) { TileClicks(link, shared).handle("bookmark", n, "rec-1") } }.awaitAll()
    assertEquals(2, link.sent.size)
    clicks().handle("bookmark", "n1", "rec-1")
    clicks().handle("bookmark", "n2", "rec-1")
    assertEquals("neither nonce was overwritten", 2, link.sent.size)
  }

  // Hold the lock across link.send and the stop below never completes: the withTimeout fails the test.
  @Test
  fun aSuspendedSendDoesNotBlockADistinctTap() = runBlocking {
    val gated = GatedLink(link)
    val first = async(Dispatchers.IO) { TileClicks(gated, prefs()).handle("bookmark", "n1", "rec-1") }
    withTimeout(5_000) { gated.entered.await() }
    withTimeout(5_000) { TileClicks(gated, prefs()).handle("stop", "n2", "rec-1") }
    assertEquals("stop sent while the bookmark send is still suspended", listOf("stop" to "rec-1"), link.sent)
    gated.release.complete(Unit)
    first.await()
    assertEquals(listOf("stop" to "rec-1", "bookmark" to "rec-1"), link.sent)
  }

  // Ignore commit()'s result in TileClicks and this sends.
  @Test
  fun tapIsDroppedWhenTheNonceCannotBeStored() = runBlocking {
    TileClicks(link, FailingPrefs(prefs())).handle("bookmark", "n1", "rec-1")
    assertTrue("nothing sent when commit fails", link.sent.isEmpty())
  }
}

private fun counter(): () -> String {
  var n = 0
  return { "nonce-${n++}" }
}
