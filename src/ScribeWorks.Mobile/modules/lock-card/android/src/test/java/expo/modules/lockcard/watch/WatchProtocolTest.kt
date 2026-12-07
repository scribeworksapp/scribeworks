package expo.modules.lockcard.watch

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class WatchProtocolTest {
  private fun resource(name: String): String =
    javaClass.classLoader!!.getResourceAsStream(name)!!.bufferedReader().readText()

  private fun assertSameJson(expected: JSONObject, actual: JSONObject) {
    val keys = expected.keys().asSequence().toSet()
    assertEquals(keys, actual.keys().asSequence().toSet())
    for (key in keys) assertEquals(key, expected.get(key).toString(), actual.get(key).toString())
  }

  private fun bytes(json: JSONObject) = json.toString().toByteArray(Charsets.UTF_8)

  private val state = JSONArray(resource("watch-state.json")).getJSONObject(0)
  private val command = JSONArray(resource("watch-command.json")).getJSONObject(0)

  @Test
  fun `every golden state decodes and encodes back with equal keys and values`() {
    val golden = JSONArray(resource("watch-state.json"))
    assertEquals(3, golden.length())
    for (i in 0 until golden.length()) {
      val entry = golden.getJSONObject(i)
      val decoded = WatchProtocol.decodeState(bytes(entry))
      assertNotNull(decoded)
      assertSameJson(entry, JSONObject(String(WatchProtocol.encodeState(decoded!!), Charsets.UTF_8)))
    }
  }

  @Test
  fun `every golden command decodes and encodes back with equal keys and values`() {
    val golden = JSONArray(resource("watch-command.json"))
    assertEquals(4, golden.length())
    for (i in 0 until golden.length()) {
      val entry = golden.getJSONObject(i)
      val decoded = WatchProtocol.decodeCommand(bytes(entry))
      assertNotNull(decoded)
      assertSameJson(entry, JSONObject(String(WatchProtocol.encodeCommand(decoded!!), Charsets.UTF_8)))
    }
  }

  @Test
  fun `a state with v 2 decodes to null`() {
    assertNull(WatchProtocol.decodeState(bytes(JSONObject(state.toString()).put("v", 2))))
  }

  @Test
  fun `a command with v 2 decodes to null`() {
    assertNull(WatchProtocol.decodeCommand(bytes(JSONObject(command.toString()).put("v", 2))))
  }

  @Test
  fun `a state missing any field decodes to null`() {
    for (key in listOf("v", "phase", "recordingId", "elapsedMs", "sentAtMs", "bookmarkCount")) {
      val broken = JSONObject(state.toString()).also { it.remove(key) }
      assertNull(key, WatchProtocol.decodeState(bytes(broken)))
    }
  }

  @Test
  fun `a command missing any field decodes to null`() {
    for (key in listOf("v", "id", "command", "recordingId", "sentAtMs")) {
      val broken = JSONObject(command.toString()).also { it.remove(key) }
      assertNull(key, WatchProtocol.decodeCommand(bytes(broken)))
    }
  }

  @Test
  fun `a state field of the wrong type decodes to null`() {
    assertNull(WatchProtocol.decodeState(bytes(JSONObject(state.toString()).put("elapsedMs", "754000"))))
    assertNull(WatchProtocol.decodeState(bytes(JSONObject(state.toString()).put("phase", 3))))
    assertNull(WatchProtocol.decodeState(bytes(JSONObject(state.toString()).put("bookmarkCount", 1.5))))
  }

  @Test
  fun `a command field of the wrong type decodes to null`() {
    assertNull(WatchProtocol.decodeCommand(bytes(JSONObject(command.toString()).put("sentAtMs", "1"))))
    assertNull(WatchProtocol.decodeCommand(bytes(JSONObject(command.toString()).put("id", 7))))
  }

  @Test
  fun `bytes that are not JSON decode to null`() {
    assertNull(WatchProtocol.decodeState("nope".toByteArray()))
    assertNull(WatchProtocol.decodeCommand(ByteArray(0)))
  }

  @Test
  fun `an unknown extra key is ignored`() {
    val withExtra = JSONObject(state.toString()).put("title", "Standup")
    assertEquals(WatchProtocol.decodeState(bytes(JSONObject(state.toString()))), WatchProtocol.decodeState(bytes(withExtra)))
    val commandWithExtra = JSONObject(command.toString()).put("x", true)
    assertNotNull(WatchProtocol.decodeCommand(bytes(commandWithExtra)))
  }

  @Test
  fun `a bookmarkCount outside the Int range decodes to null`() {
    assertNull(WatchProtocol.decodeState(bytes(JSONObject(state.toString()).put("bookmarkCount", 4_294_967_297L))))
    assertNull(WatchProtocol.decodeState(bytes(JSONObject(state.toString()).put("bookmarkCount", -4_294_967_297L))))
  }
}
