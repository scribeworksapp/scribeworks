package app.scribeworks.mobile.wear

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.collectAsState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.Text
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Words the app screen adds to `WatchText` (SCR-562 D3, D4, D11). */
object WearScreenText {
  const val NOT_CONNECTED = "Phone not connected"
  const val CONTROLS_OFF = "Controls are off"
  const val NO_TIME = "--:--"
  const val NOT_RECORDING_HINT = "Start on your phone"
  const val STOP_TITLE = "Stop and save?"
  const val PAUSE = "Pause"
  const val RESUME = "Resume"
  const val BOOKMARK = "Bookmark"
  const val STOP = "Stop"
  const val CONFIRM = "Stop and save"
  const val CANCEL = "Cancel"
}

/**
 * The Wear app screen (W1 to W6). It observes the link, sends one command per tap (no retry, D11) and shows the outcome.
 * All feedback decisions live in `SendFeedback.reduce`; this screen only runs timers, the haptic and the link calls.
 * There is no start button (D3).
 */
@Composable
fun WearScreen(link: PhoneLink, now: () -> Long = System::currentTimeMillis) {
  val linkState by link.state.collectAsState()
  var feedback by remember { mutableStateOf(FeedbackState()) }
  var nextId by remember { mutableLongStateOf(0L) }
  var tickMs by remember { mutableLongStateOf(now()) }
  val scope = rememberCoroutineScope()
  val view = LocalView.current
  // The dialog is open exactly while the reducer holds the recording it was opened for.
  val confirmingStop = feedback.stopRecordingId != null

  fun apply(event: FeedbackEvent): FeedbackEffect? {
    val (next, effect) = SendFeedback.reduce(feedback, event)
    feedback = next
    return effect
  }

  fun send(command: String, recordingId: String, bookmarkCount: Int) {
    view.confirmHaptic()
    nextId += 1
    val id = nextId.toInt()
    apply(FeedbackEvent.Tap(id, command, recordingId, bookmarkCount))
    scope.launch {
      delay(SendFeedback.PENDING_TIMEOUT_MS)
      apply(FeedbackEvent.Timeout(id))
    }
    scope.launch { apply(FeedbackEvent.Reply(id, link.send(command, recordingId))) }
  }

  val watch = (linkState as? LinkState.Connected)?.state
  LaunchedEffect(linkState) {
    if (watch != null) {
      // One reading for both, so the shown time is never below the state's elapsedMs (C1).
      val arrivedAt = now()
      tickMs = arrivedAt
      apply(FeedbackEvent.PhoneState(watch, arrivedAt))
    }
  }
  // The clock ticks only while recording; a paused time is fixed.
  LaunchedEffect(watch?.phase) {
    while (watch?.phase == "recording") {
      tickMs = now()
      delay(1000)
    }
  }
  val notice = feedback.notice
  LaunchedEffect(feedback.noticeSeq) {
    if (notice != null) {
      delay(SendFeedback.noticeDurationMs(notice))
      apply(FeedbackEvent.NoticeExpired(feedback.noticeSeq))
    }
  }

  val elapsedMs =
    when (watch?.phase) {
      "recording" -> feedback.timerStartMs?.let { maxOf(tickMs, it) - it } ?: watch.elapsedMs
      else -> watch?.elapsedMs ?: 0L
    }

  Box(Modifier.fillMaxSize().background(WearColors.Ground), contentAlignment = Alignment.Center) {
    when {
      confirmingStop && watch != null && watch.phase != "idle" ->
        StopConfirm(
          summary = stopSummary(elapsedMs, watch.bookmarkCount),
          onCancel = { apply(FeedbackEvent.StopCancelled) },
          onConfirm = {
            val effect = apply(FeedbackEvent.StopConfirmed)
            if (effect is FeedbackEffect.SendStop) send("stop", effect.recordingId, watch.bookmarkCount)
          },
        )
      // W6a: no phone state, so the controls-off layout (also what a lost connection mid-recording shows).
      watch == null -> Controls(watch = null, elapsedMs = 0L, notice = notice, onPauseResume = {}, onBookmark = {}, onStop = {})
      watch.phase == "idle" -> NotRecording(notice)
      else ->
        Controls(
          watch = watch,
          elapsedMs = elapsedMs,
          notice = notice,
          onPauseResume = { send(if (watch.phase == "paused") "resume" else "pause", watch.recordingId, watch.bookmarkCount) },
          onBookmark = { send("bookmark", watch.recordingId, watch.bookmarkCount) },
          onStop = {
            apply(FeedbackEvent.StopConfirmOpened(watch.recordingId))
          },
        )
    }
  }
}

private fun stopSummary(elapsedMs: Long, bookmarks: Int): String {
  val count = WatchText.bookmarks(bookmarks)
  return if (count.isEmpty()) WatchText.time(elapsedMs) else "${WatchText.time(elapsedMs)} · $count"
}

@Composable
private fun NotRecording(notice: Notice?) {
  Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
    Image(
      painter = painterResource(R.drawable.ic_launcher_foreground),
      contentDescription = null,
      modifier = Modifier.size(56.dp).clip(RoundedCornerShape(14.dp)).background(WearColors.Signal),
    )
    Text(
      "Not recording",
      color = WearColors.Ink,
      style = MaterialTheme.typography.titleMedium,
      fontWeight = FontWeight.Bold,
      modifier = Modifier.padding(top = 8.dp),
    )
    if (notice != null) {
      NoticeLine(notice)
    } else {
      Text(WearScreenText.NOT_RECORDING_HINT, color = WearColors.InkMuted, style = MaterialTheme.typography.bodySmall)
    }
  }
}

@Composable
private fun Controls(
  watch: WatchState?,
  elapsedMs: Long,
  notice: Notice?,
  onPauseResume: () -> Unit,
  onBookmark: () -> Unit,
  onStop: () -> Unit,
) {
  val enabled = watch != null
  val recording = watch?.phase == "recording"
  val paused = watch?.phase == "paused"
  Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
    when {
      !enabled -> Text(WearScreenText.NOT_CONNECTED, color = WearColors.InkMuted, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
      recording -> Text("● " + WatchText.title(watch!!), color = WearColors.SignalText, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
      else -> Text("‖ " + WatchText.title(watch!!), color = WearColors.Wait, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
    }
    Text(
      if (enabled) WatchText.time(elapsedMs) else WearScreenText.NO_TIME,
      color = if (enabled) WearColors.Ink else WearColors.InkMuted,
      style = MaterialTheme.typography.numeralMedium,
    )
    when {
      !enabled -> Text(WearScreenText.CONTROLS_OFF, color = WearColors.InkMuted, style = MaterialTheme.typography.bodySmall)
      notice != null -> NoticeLine(notice)
      else -> {
        val bookmarks = WatchText.bookmarks(watch!!.bookmarkCount)
        if (bookmarks.isEmpty()) {
          Text(" ", style = MaterialTheme.typography.bodySmall)
        } else {
          Row(verticalAlignment = Alignment.CenterVertically) {
            Image(
              painter = painterResource(R.drawable.tile_ic_bookmark),
              contentDescription = null,
              colorFilter = ColorFilter.tint(WearColors.InkMuted),
              modifier = Modifier.size(12.dp),
            )
            Text(bookmarks, color = WearColors.InkMuted, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(start = 4.dp))
          }
        }
      }
    }
    Row(Modifier.padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
      RoundButton(
        icon = if (paused) R.drawable.tile_ic_resume else R.drawable.tile_ic_pause,
        name = if (paused) WearScreenText.RESUME else WearScreenText.PAUSE,
        tint = if (paused) WearColors.SignalText else WearColors.Ink,
        enabled = enabled,
        onClick = onPauseResume,
      )
      RoundButton(
        icon = R.drawable.tile_ic_bookmark,
        name = WearScreenText.BOOKMARK,
        tint = if (notice is Notice.BookmarkAdded) WearColors.Ok else WearColors.Ink,
        enabled = enabled,
        highlighted = notice is Notice.BookmarkAdded,
        onClick = onBookmark,
      )
    }
    Row(
      Modifier.padding(top = 6.dp)
        .width(122.dp)
        .height(40.dp)
        .clip(RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp, bottomStart = 28.dp, bottomEnd = 28.dp))
        .background(if (enabled) WearColors.Signal else WearColors.Button.copy(alpha = 0.5f))
        .semantics { contentDescription = WearScreenText.STOP; if (!enabled) disabled() }
        .clickable(enabled = enabled, onClick = onStop),
      horizontalArrangement = Arrangement.Center,
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Image(
        painter = painterResource(R.drawable.tile_ic_stop),
        contentDescription = null,
        colorFilter = ColorFilter.tint(if (enabled) WearColors.SignalInk else WearColors.InkMuted),
        modifier = Modifier.size(16.dp),
      )
      Text(
        WearScreenText.STOP,
        color = if (enabled) WearColors.SignalInk else WearColors.InkMuted,
        style = MaterialTheme.typography.titleSmall,
        fontWeight = FontWeight.Bold,
        modifier = Modifier.padding(start = 6.dp),
      )
    }
  }
}

@Composable
private fun NoticeLine(notice: Notice) {
  val color = if (notice == Notice.CouldntReach) WearColors.Bad else WearColors.Ok
  val mark = if (notice == Notice.CouldntReach) "⚠ " else "✓ "
  Text(mark + SendFeedback.text(notice), color = color, style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.Bold)
}

@Composable
private fun RoundButton(
  icon: Int,
  name: String,
  tint: Color,
  enabled: Boolean,
  onClick: () -> Unit,
  highlighted: Boolean = false,
) {
  val shape = RoundedCornerShape(24.dp)
  Box(
    Modifier.width(62.dp)
      .height(48.dp)
      .clip(shape)
      .background(if (enabled) WearColors.Button else WearColors.Button.copy(alpha = 0.5f), shape)
      .then(if (highlighted) Modifier.border(BorderStroke(2.dp, WearColors.Ok), shape) else Modifier)
      .semantics { contentDescription = name; if (!enabled) disabled() }
      .clickable(enabled = enabled, onClick = onClick),
    contentAlignment = Alignment.Center,
  ) {
    Image(
      painter = painterResource(icon),
      contentDescription = null,
      colorFilter = ColorFilter.tint(if (enabled) tint else WearColors.InkMuted.copy(alpha = 0.6f)),
      modifier = Modifier.size(22.dp),
    )
  }
}

@Composable
private fun StopConfirm(summary: String, onCancel: () -> Unit, onConfirm: () -> Unit) {
  Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
    Box(Modifier.size(40.dp).clip(RoundedCornerShape(20.dp)).background(WearColors.Signal), contentAlignment = Alignment.Center) {
      Image(
        painter = painterResource(R.drawable.tile_ic_stop),
        contentDescription = null,
        colorFilter = ColorFilter.tint(WearColors.SignalInk),
        modifier = Modifier.size(16.dp),
      )
    }
    Text(
      WearScreenText.STOP_TITLE,
      color = WearColors.Ink,
      style = MaterialTheme.typography.titleMedium,
      fontWeight = FontWeight.Bold,
      modifier = Modifier.padding(top = 6.dp),
    )
    Text(summary, color = WearColors.InkMuted, style = MaterialTheme.typography.bodySmall)
    Row(Modifier.padding(top = 14.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
      ConfirmButton("✕", WearScreenText.CANCEL, WearColors.Button, WearColors.Ink, onCancel)
      ConfirmButton("✓", WearScreenText.CONFIRM, WearColors.Signal, WearColors.SignalInk, onConfirm)
    }
  }
}

@Composable
private fun ConfirmButton(glyph: String, name: String, background: Color, ink: Color, onClick: () -> Unit) {
  Box(
    Modifier.width(64.dp)
      .height(40.dp)
      .clip(RoundedCornerShape(20.dp))
      .background(background)
      .semantics { contentDescription = name }
      .clickable(onClick = onClick),
    contentAlignment = Alignment.Center,
  ) {
    Text(glyph, color = ink, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
  }
}
