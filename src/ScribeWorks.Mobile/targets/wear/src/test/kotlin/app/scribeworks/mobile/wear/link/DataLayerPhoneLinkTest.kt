package app.scribeworks.mobile.wear.link

import app.scribeworks.mobile.wear.LinkState
import app.scribeworks.mobile.wear.SendResult
import app.scribeworks.mobile.wear.WatchProtocol
import app.scribeworks.mobile.wear.WatchState
import java.io.IOException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class DataLayerPhoneLinkTest {
  private val idle = WatchState("idle", "", 0, 0, 0)
  private val recording = WatchState("recording", "r1", 1_000, 5_000, 0)
  private val newer = WatchState("paused", "r1", 2_000, 6_000, 1)
  private val older = WatchState("recording", "r1", 500, 4_000, 0)

  private class FakeStates(var initial: CompletableDeferred<ByteArray?> = CompletableDeferred(null)) : StatePort {
    val updates = MutableSharedFlow<ByteArray>(extraBufferCapacity = 16)

    override suspend fun current(): ByteArray? = initial.await()

    override fun changes(): Flow<ByteArray> = updates
  }

  private class FakeNodes(var ids: Set<String>) : PhoneNodesPort {
    val updates = MutableSharedFlow<Set<String>>(extraBufferCapacity = 16)

    override suspend fun reachable(): Set<String> = ids

    override fun changes(): Flow<Set<String>> = updates
  }

  private class FakeCommands(var failure: Exception? = null) : CommandPort {
    val sent = mutableListOf<Triple<String, String, ByteArray>>()

    override suspend fun send(nodeId: String, path: String, bytes: ByteArray) {
      sent += Triple(nodeId, path, bytes)
      failure?.let { throw it }
    }
  }

  private class Rig(
    val states: FakeStates,
    val nodes: FakeNodes,
    val commands: FakeCommands,
    val link: DataLayerPhoneLink,
  )

  private fun TestScope.rig(
    nodeIds: Set<String> = setOf("phone"),
    initial: ByteArray? = null,
    clock: () -> Long = { 42_000L },
  ): Rig {
    val states = FakeStates(CompletableDeferred(initial))
    val nodes = FakeNodes(nodeIds)
    val commands = FakeCommands()
    var n = 0
    val link = DataLayerPhoneLink(states, nodes, commands, backgroundScope, clock, { "id-${++n}" })
    return Rig(states, nodes, commands, link)
  }

  private fun TestScope.collect(rig: Rig) {
    backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { rig.link.state.collect {} }
    runCurrent()
  }

  private fun bytes(state: WatchState) = WatchProtocol.encodeState(state)

  @Test
  fun no_phone_node_is_not_connected() = runTest {
    val r = rig(nodeIds = emptySet())
    collect(r)
    assertEquals(LinkState.NotConnected, r.link.state.value)
  }

  @Test
  fun phone_node_without_an_item_is_connected_idle() = runTest {
    val r = rig()
    collect(r)
    assertEquals(LinkState.Connected(idle), r.link.state.value)
  }

  @Test
  fun node_plus_a_recording_item_is_connected_recording() = runTest {
    val r = rig(initial = bytes(recording))
    collect(r)
    assertEquals(LinkState.Connected(recording), r.link.state.value)
  }

  @Test
  fun a_new_item_replaces_the_state() = runTest {
    val r = rig(initial = bytes(recording))
    collect(r)
    r.states.updates.tryEmit(bytes(newer))
    runCurrent()
    assertEquals(LinkState.Connected(newer), r.link.state.value)
  }

  @Test
  fun an_undecodable_item_keeps_the_old_state() = runTest {
    val r = rig(initial = bytes(recording))
    collect(r)
    r.states.updates.tryEmit("not json".toByteArray())
    runCurrent()
    assertEquals(LinkState.Connected(recording), r.link.state.value)
  }

  @Test
  fun the_node_leaving_is_not_connected() = runTest {
    val r = rig(initial = bytes(recording))
    collect(r)
    r.nodes.updates.tryEmit(emptySet())
    runCurrent()
    assertEquals(LinkState.NotConnected, r.link.state.value)
  }

  @Test
  fun an_initial_read_resolving_after_a_newer_listener_event_does_not_replace_it() = runTest {
    val r = rig()
    r.states.initial = CompletableDeferred()
    collect(r)
    r.states.updates.tryEmit(bytes(newer))
    runCurrent()
    // The older item resolves late. Without StateOrder.apply in the link this assertion fails.
    r.states.initial.complete(bytes(older))
    runCurrent()
    assertEquals(LinkState.Connected(newer), r.link.state.value)
  }

  @Test
  fun after_not_connected_then_connected_an_older_delayed_item_does_not_win() = runTest {
    val r = rig()
    r.states.initial = CompletableDeferred()
    collect(r)
    r.states.updates.tryEmit(bytes(newer))
    r.nodes.updates.tryEmit(emptySet())
    runCurrent()
    assertEquals(LinkState.NotConnected, r.link.state.value)
    r.nodes.updates.tryEmit(setOf("phone"))
    r.states.initial.complete(bytes(older))
    runCurrent()
    // Without StateOrder.apply in the link this assertion fails.
    assertEquals(LinkState.Connected(newer), r.link.state.value)
  }

  @Test
  fun send_with_no_node_is_not_connected_and_sends_nothing() = runTest {
    val r = rig(nodeIds = emptySet())
    assertEquals(SendResult.NOT_CONNECTED, r.link.send("pause", "r1"))
    assertTrue(r.commands.sent.isEmpty())
  }

  @Test
  fun a_failing_send_is_failed_and_sent_once() = runTest {
    val r = rig()
    r.commands.failure = IOException("no")
    assertEquals(SendResult.FAILED, r.link.send("stop", "r1"))
    // Without D11 (no retry) this fails: a retry would make two sends.
    assertEquals(1, r.commands.sent.size)
  }

  @Test
  fun a_sent_payload_decodes_with_the_clock_the_recording_id_and_a_new_id_each_time() = runTest {
    val r = rig(clock = { 42_000L })
    assertEquals(SendResult.SENT, r.link.send("bookmark", "r1"))
    assertEquals(SendResult.SENT, r.link.send("bookmark", "r1"))
    val (node, path, first) = r.commands.sent[0]
    assertEquals("phone", node)
    assertEquals(WatchProtocol.COMMAND_PATH, path)
    val a = WatchProtocol.decodeCommand(first)!!
    val b = WatchProtocol.decodeCommand(r.commands.sent[1].third)!!
    assertEquals("bookmark", a.command)
    assertEquals("r1", a.recordingId)
    assertEquals(42_000L, a.sentAtMs)
    assertTrue(a.id != b.id)
  }

  @Test
  fun a_cold_send_with_no_collector_reaches_a_reachable_node() = runTest {
    val r = rig()
    assertEquals(SendResult.SENT, r.link.send("pause", "r1"))
    assertEquals(1, r.commands.sent.size)
  }
}
