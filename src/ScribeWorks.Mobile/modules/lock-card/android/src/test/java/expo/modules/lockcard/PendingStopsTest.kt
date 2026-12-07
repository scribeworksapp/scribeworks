package expo.modules.lockcard

import org.json.JSONArray
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

class PendingStopsTest {
  @get:Rule val tmp = TemporaryFolder()

  private val golden: String =
    javaClass.classLoader!!.getResourceAsStream("pending-stops.json")!!.bufferedReader().readText()

  private fun stop(id: String) = PendingStop(id, "file:///x/$id.m4a", 1000, 2000, 420, listOf(5, 9), StartedFrom.APP)

  @Test
  fun `decodes the golden and encodes it back with equal keys and values`() {
    val decoded = PendingStops.decode(golden)
    assertEquals(2, decoded.size)
    assertEquals(listOf(4200L, 17500L), decoded[0].bookmarksMs)
    assertEquals(-210, decoded[1].utcOffsetMinutes)
    assertTrue(decoded[1].bookmarksMs.isEmpty())
    assertEquals(listOf(StartedFrom.LOCK_SCREEN, StartedFrom.APP), decoded.map { it.startedFrom })

    val expected = JSONArray(golden)
    val actual = JSONArray(PendingStops.encode(decoded))
    assertEquals(expected.length(), actual.length())
    for (i in 0 until expected.length()) {
      val e = expected.getJSONObject(i)
      val a = actual.getJSONObject(i)
      val keys = e.keys().asSequence().toSet()
      assertEquals(keys, a.keys().asSequence().toSet())
      for (key in keys) assertEquals(key, e.get(key).toString(), a.get(key).toString())
    }
  }

  @Test
  fun `an entry without startedFrom decodes as app`() {
    val old = """[{"id":"a","fileUri":"file:///x/a.m4a","durationMs":1,"startedAtMs":2,"utcOffsetMinutes":0,"bookmarksMs":[]}]"""
    assertEquals(StartedFrom.APP, PendingStops.decode(old).single().startedFrom)
  }

  @Test
  fun `a lock screen stop survives encode and decode`() {
    val stop = stop("a").copy(startedFrom = StartedFrom.LOCK_SCREEN)
    assertEquals(StartedFrom.LOCK_SCREEN, PendingStops.decode(PendingStops.encode(listOf(stop))).single().startedFrom)
    assertEquals("lockScreen", stop.toMap()["startedFrom"])
  }

  @Test
  fun `a missing file lists empty`() {
    assertTrue(PendingStops.list(File(tmp.root, "lock-card/pending-stops.json")).isEmpty())
  }

  @Test
  fun `append then ack removes one`() {
    val file = File(tmp.root, "lock-card/pending-stops.json")
    PendingStops.append(file, stop("a"))
    PendingStops.append(file, stop("b"))
    assertEquals(listOf("a", "b"), PendingStops.list(file).map { it.id })
    PendingStops.ack(file, "a")
    assertEquals(listOf("b"), PendingStops.list(file).map { it.id })
  }

  @Test
  fun `acking an unknown id changes nothing`() {
    val file = File(tmp.root, "lock-card/pending-stops.json")
    PendingStops.append(file, stop("a"))
    val before = file.readText()
    PendingStops.ack(file, "nope")
    assertEquals(before, file.readText())
    assertEquals(listOf("a"), PendingStops.list(file).map { it.id })
  }
}
