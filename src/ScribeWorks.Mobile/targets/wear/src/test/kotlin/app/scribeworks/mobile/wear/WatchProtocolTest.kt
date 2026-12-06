package app.scribeworks.mobile.wear

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The wear copy of the codec, against the same goldens as the phone's (modules/lock-card/fixtures). */
class WatchProtocolTest {
  private fun golden(name: String): JSONArray {
    val stream = javaClass.classLoader!!.getResourceAsStream(name) ?: error("golden $name is not on the test classpath")
    return JSONArray(stream.bufferedReader().use { it.readText() })
  }

  // Android's org.json has no `similar`: same keys, equal values (both sides come through the same parser).
  private fun same(a: JSONObject, b: JSONObject) = a.keys().asSequence().toSet() == b.keys().asSequence().toSet() && a.keys().asSequence().all { a.get(it) == b.get(it) }

  private fun bytes(json: JSONObject) = json.toString().toByteArray(Charsets.UTF_8)

  @Test
  fun paths_and_capabilities() {
    assertEquals("/scribeworks/recorder/state", WatchProtocol.STATE_PATH)
    assertEquals("/scribeworks/recorder/command", WatchProtocol.COMMAND_PATH)
    assertEquals("scribeworks_phone", WatchProtocol.PHONE_CAPABILITY)
    assertEquals("scribeworks_watch", WatchProtocol.WATCH_CAPABILITY)
  }

  @Test
  fun state_goldens_decode_and_round_trip() {
    val golden = golden("watch-state.json")
    assertEquals(3, golden.length())
    for (i in 0 until golden.length()) {
      val json = golden.getJSONObject(i)
      val state = WatchProtocol.decodeState(bytes(json))
      assertNotNull("state golden $i", state)
      assertEquals(json.getString("phase"), state!!.phase)
      assertEquals(json.getString("recordingId"), state.recordingId)
      assertEquals(json.getLong("elapsedMs"), state.elapsedMs)
      assertEquals(json.getLong("sentAtMs"), state.sentAtMs)
      assertEquals(json.getInt("bookmarkCount"), state.bookmarkCount)
      assertEquals(state, WatchProtocol.decodeState(WatchProtocol.encodeState(state)))
      assertTrue("encoded state $i matches the golden", same(json, JSONObject(String(WatchProtocol.encodeState(state)))))
    }
  }

  @Test
  fun command_goldens_decode_and_round_trip() {
    val golden = golden("watch-command.json")
    assertEquals(4, golden.length())
    val seen = mutableListOf<String>()
    for (i in 0 until golden.length()) {
      val json = golden.getJSONObject(i)
      val command = WatchProtocol.decodeCommand(bytes(json))
      assertNotNull("command golden $i", command)
      assertEquals(json.getString("id"), command!!.id)
      assertEquals(json.getString("command"), command.command)
      assertEquals(json.getString("recordingId"), command.recordingId)
      assertEquals(json.getLong("sentAtMs"), command.sentAtMs)
      assertEquals(command, WatchProtocol.decodeCommand(WatchProtocol.encodeCommand(command)))
      assertTrue("encoded command $i matches the golden", same(json, JSONObject(String(WatchProtocol.encodeCommand(command)))))
      seen += command.command
    }
    assertEquals(listOf("pause", "resume", "bookmark", "stop"), seen)
  }

  @Test
  fun unknown_keys_are_ignored() {
    val json = golden("watch-state.json").getJSONObject(0).put("title", "Standup")
    assertNotNull(WatchProtocol.decodeState(bytes(json)))
  }

  @Test
  fun other_versions_are_rejected() {
    assertNull(WatchProtocol.decodeState(bytes(golden("watch-state.json").getJSONObject(0).put("v", 2))))
    assertNull(WatchProtocol.decodeCommand(bytes(golden("watch-command.json").getJSONObject(0).put("v", 2))))
  }

  @Test
  fun a_missing_field_is_rejected() {
    for (key in listOf("v", "phase", "recordingId", "elapsedMs", "sentAtMs", "bookmarkCount")) {
      val json = golden("watch-state.json").getJSONObject(0)
      json.remove(key)
      assertNull("state without $key", WatchProtocol.decodeState(bytes(json)))
    }
    for (key in listOf("v", "id", "command", "recordingId", "sentAtMs")) {
      val json = golden("watch-command.json").getJSONObject(0)
      json.remove(key)
      assertNull("command without $key", WatchProtocol.decodeCommand(bytes(json)))
    }
  }

  @Test
  fun a_field_of_the_wrong_type_is_rejected() {
    assertNull(WatchProtocol.decodeState(bytes(golden("watch-state.json").getJSONObject(0).put("elapsedMs", "754000"))))
    assertNull(WatchProtocol.decodeState(bytes(golden("watch-state.json").getJSONObject(0).put("bookmarkCount", 1.5))))
    assertNull(WatchProtocol.decodeState(bytes(golden("watch-state.json").getJSONObject(0).put("phase", 7))))
    assertNull(WatchProtocol.decodeCommand(bytes(golden("watch-command.json").getJSONObject(0).put("sentAtMs", "1"))))
  }

  @Test
  fun a_command_id_of_the_wrong_type_is_rejected() {
    assertNull(WatchProtocol.decodeCommand(bytes(golden("watch-command.json").getJSONObject(0).put("id", 7))))
  }

  @Test
  fun a_bookmarkCount_outside_the_Int_range_is_rejected() {
    assertNull(WatchProtocol.decodeState(bytes(golden("watch-state.json").getJSONObject(0).put("bookmarkCount", 4_294_967_297L))))
    assertNull(WatchProtocol.decodeState(bytes(golden("watch-state.json").getJSONObject(0).put("bookmarkCount", -4_294_967_297L))))
  }

  @Test
  fun an_unknown_command_key_is_ignored_but_an_unknown_command_is_rejected() {
    assertNotNull(WatchProtocol.decodeCommand(bytes(golden("watch-command.json").getJSONObject(0).put("x", true))))
    assertNull(WatchProtocol.decodeCommand(bytes(golden("watch-command.json").getJSONObject(0).put("command", "Pause"))))
  }

  @Test
  fun an_unknown_phase_or_command_is_rejected() {
    assertNull(WatchProtocol.decodeState(bytes(golden("watch-state.json").getJSONObject(0).put("phase", "starting"))))
    assertNull(WatchProtocol.decodeCommand(bytes(golden("watch-command.json").getJSONObject(0).put("command", "start"))))
  }

  @Test
  fun garbage_is_rejected() {
    assertNull(WatchProtocol.decodeState("not json".toByteArray()))
    assertNull(WatchProtocol.decodeCommand(ByteArray(0)))
  }
}
