package app.scribeworks.mobile.wear.link

import app.scribeworks.mobile.wear.LinkState
import app.scribeworks.mobile.wear.SendResult
import app.scribeworks.mobile.wear.WatchProtocol
import app.scribeworks.mobile.wear.WatchState
import java.io.IOException
import java.util.UUID
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.advanceTimeBy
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
    val listeners = mutableListOf<(ByteArray) -> Unit>()
    var registerGate: CompletableDeferred<Unit>? = null
    var registerFailures = 0
    var currentCalls = 0
    var closed = 0

    override suspend fun current(): ByteArray? {
      currentCalls++
      return initial.await()
    }

    override suspend fun register(onChange: (ByteArray) -> Unit): AutoCloseable =
      // The same rollback the Play Services port uses; the listener is live from the start of registration.
      registerOrRollback(
        add = {
          listeners += onChange
          registerGate?.await()
          if (registerFailures > 0) {
            registerFailures--
            throw IOException("register")
          }
        },
        remove = {
          closed++
          listeners -= onChange
        },
      )

    fun fire(bytes: ByteArray) = listeners.toList().forEach { it(bytes) }
  }

  private class FakeNodes(var ids: Set<String>) : PhoneNodesPort {
    val listeners = mutableListOf<() -> Unit>()
    var holdLookups = false
    var registerGate: CompletableDeferred<Unit>? = null
    val held = mutableListOf<CompletableDeferred<Set<String>>>()
    var lookups = 0
    var closed = 0

    override suspend fun reachable(): Set<String> {
      lookups++
      if (!holdLookups) return ids
      val answer = CompletableDeferred<Set<String>>()
      held += answer
      return answer.await()
    }

    override suspend fun register(onChange: () -> Unit): AutoCloseable =
      registerOrRollback(
        add = {
          listeners += onChange
          registerGate?.await()
        },
        remove = {
          closed++
          listeners -= onChange
        },
      )

    fun fire() = listeners.toList().forEach { it() }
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
    val errors: MutableList<Throwable>,
  )

  private fun TestScope.rig(
    nodeIds: Set<String> = setOf("phone"),
    initial: ByteArray? = null,
    clock: () -> Long = { 42_000L },
  ): Rig {
    val states = FakeStates(CompletableDeferred(initial))
    val nodes = FakeNodes(nodeIds)
    val commands = FakeCommands()
    val errors = mutableListOf<Throwable>()
    var n = 0
    val link =
      DataLayerPhoneLink(
        states, nodes, commands, backgroundScope, clock, { "id-${++n}" },
        onError = { errors += it },
        retryDelayMs = RETRY_MS,
      )
    return Rig(states, nodes, commands, link, errors)
  }

  private fun TestScope.collect(rig: Rig): Job {
    val job = backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { rig.link.state.collect {} }
    runCurrent()
    return job
  }

  private fun bytes(state: WatchState) = WatchProtocol.encodeState(state)

  @Test
  fun no_phone_node_is_not_connected() = runTest {
    val r = rig(nodeIds = emptySet())
    collect(r)
    // The lookup ran, so this isn't just the initial value of an upstream that never started.
    assertTrue(r.nodes.lookups >= 1)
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
    r.states.fire(bytes(newer))
    runCurrent()
    assertEquals(LinkState.Connected(newer), r.link.state.value)
  }

  @Test
  fun an_undecodable_item_keeps_the_old_state() = runTest {
    val r = rig(initial = bytes(recording))
    collect(r)
    r.states.fire("not json".toByteArray())
    runCurrent()
    assertEquals(LinkState.Connected(recording), r.link.state.value)
  }

  @Test
  fun the_node_leaving_is_not_connected() = runTest {
    val r = rig(initial = bytes(recording))
    collect(r)
    r.nodes.ids = emptySet(); r.nodes.fire()
    runCurrent()
    assertEquals(LinkState.NotConnected, r.link.state.value)
  }

  @Test
  fun an_initial_read_resolving_after_a_newer_listener_event_does_not_replace_it() = runTest {
    val r = rig()
    r.states.initial = CompletableDeferred()
    collect(r)
    r.states.fire(bytes(newer))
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
    r.states.fire(bytes(newer))
    r.nodes.ids = emptySet(); r.nodes.fire()
    runCurrent()
    assertEquals(LinkState.NotConnected, r.link.state.value)
    r.nodes.ids = setOf("phone"); r.nodes.fire()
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

  @Test
  fun the_default_id_generator_makes_a_distinct_uuid_per_send() = runTest {
    val commands = FakeCommands()
    val link = DataLayerPhoneLink(FakeStates(), FakeNodes(setOf("phone")), commands, backgroundScope)
    link.send("pause", "r1")
    link.send("pause", "r1")
    val ids = commands.sent.map { WatchProtocol.decodeCommand(it.third)!!.id }
    // Fails if production stops generating UUIDs (a constant or empty id).
    assertEquals(2, ids.toSet().size)
    ids.forEach { assertEquals(it, UUID.fromString(it).toString()) }
  }

  @Test
  fun the_initial_read_waits_for_listener_registration_and_a_change_during_it_is_kept() = runTest {
    val r = rig()
    r.states.initial = CompletableDeferred(bytes(older))
    r.states.registerGate = CompletableDeferred()
    collect(r)
    // Registration is still pending: reading now could miss a change made before the listener is live.
    assertEquals(0, r.states.currentCalls)
    r.states.fire(bytes(newer))
    r.states.registerGate!!.complete(Unit)
    runCurrent()
    assertEquals(1, r.states.currentCalls)
    assertEquals(LinkState.Connected(newer), r.link.state.value)
  }

  @Test
  fun the_listeners_are_removed_when_the_last_collector_goes() = runTest {
    val r = rig()
    val job = collect(r)
    assertEquals(0, r.nodes.closed)
    job.cancel()
    advanceTimeBy(5_001)
    runCurrent()
    // Fails if the capability listener is never removed.
    assertEquals(1, r.nodes.closed)
    assertEquals(1, r.states.closed)
    assertTrue(r.nodes.listeners.isEmpty() && r.states.listeners.isEmpty())
  }

  @Test
  fun an_older_node_lookup_finishing_last_does_not_overwrite_a_newer_one() = runTest {
    val r = rig()
    r.nodes.holdLookups = true
    collect(r)
    r.nodes.fire()
    runCurrent()
    assertEquals(2, r.nodes.held.size)
    r.nodes.held[1].complete(setOf("phone"))
    runCurrent()
    r.nodes.held[0].complete(emptySet())
    runCurrent()
    // Fails without superseding older lookups: the late empty answer would make this NotConnected.
    assertEquals(LinkState.Connected(idle), r.link.state.value)
  }

  @Test
  fun resubscribing_keeps_the_newest_state_and_does_not_show_a_stale_connected() = runTest {
    val r = rig(initial = bytes(newer))
    val first = collect(r)
    assertEquals(LinkState.Connected(newer), r.link.state.value)
    first.cancel()
    advanceTimeBy(5_001)
    runCurrent()
    // The phone went away while nobody listened, and an older item will arrive late.
    r.nodes.holdLookups = true
    r.states.initial = CompletableDeferred(bytes(older))
    val seen = mutableListOf<LinkState>()
    backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { r.link.state.collect { seen += it } }
    runCurrent()
    assertEquals(LinkState.NotConnected, r.link.state.value)
    // No Connected, not even the cached one, before a fresh lookup confirms the phone.
    assertTrue(seen.isNotEmpty() && seen.all { it == LinkState.NotConnected })
    r.nodes.held.last().complete(setOf("phone"))
    runCurrent()
    // The older item must not become the baseline, and the cached Connected must not be trusted before the lookup.
    assertEquals(LinkState.Connected(newer), r.link.state.value)
    assertEquals(LinkState.Connected(newer), seen.last())
  }

  @Test
  fun a_state_registration_pending_when_the_collector_is_cancelled_is_still_removed() = runTest {
    val r = rig()
    r.states.registerGate = CompletableDeferred()
    val job = collect(r)
    assertEquals(0, r.states.closed)
    job.cancel()
    advanceTimeBy(5_001)
    runCurrent()
    // Fails without registerOrRollback: the cancelled registration would never be removed.
    assertEquals(1, r.states.closed)
    assertTrue(r.states.listeners.isEmpty())
  }

  @Test
  fun a_node_registration_pending_when_the_collector_is_cancelled_is_still_removed() = runTest {
    val r = rig()
    r.nodes.registerGate = CompletableDeferred()
    val job = collect(r)
    assertEquals(0, r.nodes.closed)
    job.cancel()
    advanceTimeBy(5_001)
    runCurrent()
    // Fails without registerOrRollback: the cancelled registration would never be removed.
    assertEquals(1, r.nodes.closed)
    assertTrue(r.nodes.listeners.isEmpty())
  }

  @Test
  fun an_upstream_error_shows_not_connected_and_recovers_after_the_backoff() = runTest {
    val r = rig(initial = bytes(recording))
    r.states.registerFailures = 1
    collect(r)
    assertEquals(1, r.errors.size)
    assertEquals(LinkState.NotConnected, r.link.state.value)
    advanceTimeBy(RETRY_MS - 1)
    runCurrent()
    assertEquals(LinkState.NotConnected, r.link.state.value)
    advanceTimeBy(1)
    runCurrent()
    // Fails if the upstream is not restarted after an error.
    assertEquals(LinkState.Connected(recording), r.link.state.value)
  }

  private companion object {
    const val RETRY_MS = 1_000L
  }
}
