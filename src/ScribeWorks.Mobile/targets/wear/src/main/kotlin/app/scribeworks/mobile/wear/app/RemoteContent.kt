package app.scribeworks.mobile.wear.app

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.role
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.Text
import androidx.wear.compose.material3.TimeSource
import androidx.wear.compose.material3.TimeText
import app.scribeworks.mobile.wear.LinkState
import app.scribeworks.mobile.wear.WatchState
import app.scribeworks.mobile.wear.WatchText
import app.scribeworks.mobile.wear.WearColors

/** The words on the app screen, and nothing else: never a title, person or transcript (SCR-562 D4). */
object RemoteStrings {
  const val NOT_CONNECTED = "Phone not connected"
  const val CONTROLS_OFF = "Controls are off"
  const val COULDNT_REACH = "Couldn't reach your phone"
  const val START_ON_PHONE = "Start on your phone"
  const val STOP_AND_SAVE = "Stop and save?"
  const val SAVED = "Saved"
  const val NO_TIME = "--:--"
}

/** Stateless: everything on screen comes from the arguments, so previews and screenshots can show any moment. */
@Composable
fun RemoteContent(
  link: LinkState,
  nowMs: Long,
  notice: Notice?,
  confirming: Boolean,
  timeSource: TimeSource,
  onPauseResume: () -> Unit,
  onBookmark: () -> Unit,
  onStop: () -> Unit,
  onCancelStop: () -> Unit,
  onConfirmStop: () -> Unit,
  timerStartMs: Long? = null,
) {
  Box(Modifier.fillMaxSize().background(WearColors.Ground)) {
    val state = (link as? LinkState.Connected)?.state
    val active = state != null && (state.phase == "recording" || state.phase == "paused")
    when {
      state != null && active && confirming -> ConfirmStop(state, nowMs, timerStartMs, onCancelStop, onConfirmStop)
      state != null && active -> {
        Controls(state, nowMs, timerStartMs, notice, enabled = true, onPauseResume, onBookmark, onStop)
        TimeText(timeSource = timeSource)
      }
      state != null -> {
        NotRecording(notice)
        TimeText(timeSource = timeSource)
      }
      else -> {
        Controls(null, nowMs, null, null, enabled = false, onPauseResume, onBookmark, onStop)
        TimeText(timeSource = timeSource)
      }
    }
  }
}

@Composable
private fun Controls(
  state: WatchState?,
  nowMs: Long,
  timerStartMs: Long?,
  notice: Notice?,
  enabled: Boolean,
  onPauseResume: () -> Unit,
  onBookmark: () -> Unit,
  onStop: () -> Unit,
) {
  val paused = state?.phase == "paused"
  val reach = notice is Notice.CouldntReach
  val added = notice is Notice.BookmarkAdded
  Column(Modifier.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally) {
    Spacer(Modifier.height(26.dp))
    // Title line.
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
      when {
        state == null -> RemoteIconView(RemoteIcon.PhoneOff, WearColors.InkMuted, 16.dp)
        paused -> RemoteIconView(RemoteIcon.Pause, WearColors.Wait, 14.dp)
        else -> RemoteIconView(RemoteIcon.Dot, WearColors.SignalText, 9.dp)
      }
      Text(
        text = if (state == null) RemoteStrings.NOT_CONNECTED else WatchText.title(state),
        modifier = Modifier.testTag("title"),
        color = if (state == null) WearColors.InkMuted else if (paused) WearColors.Wait else WearColors.SignalText,
        style = MaterialTheme.typography.titleSmall,
        fontWeight = FontWeight.Bold,
        maxLines = 1,
      )
    }
    Text(
      text = if (state == null) RemoteStrings.NO_TIME else WatchText.time(RemoteController.shownMs(state, timerStartMs, nowMs)),
      modifier = Modifier.testTag("time"),
      color = if (state == null) WearColors.InkMuted else WearColors.Ink,
      style = MaterialTheme.typography.numeralMedium,
      maxLines = 1,
    )
    // Line under the time: bookmark count, or what just happened.
    Row(
      Modifier.height(20.dp),
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
      val text: String
      val color: Color
      val icon: RemoteIcon?
      when {
        state == null -> { text = RemoteStrings.CONTROLS_OFF; color = WearColors.InkMuted; icon = null }
        reach -> { text = RemoteStrings.COULDNT_REACH; color = WearColors.Bad; icon = RemoteIcon.Warning }
        notice is Notice.BookmarkAdded -> {
          text = "Bookmark ${notice.number} added"; color = WearColors.Ok; icon = RemoteIcon.Check
        }
        else -> { text = WatchText.bookmarks(state.bookmarkCount); color = WearColors.InkMuted; icon = RemoteIcon.Bookmark }
      }
      if (text.isNotEmpty()) {
        if (icon != null) RemoteIconView(icon, color, 14.dp)
        Text(
          text = text,
          modifier = Modifier.testTag("line"),
          color = color,
          style = MaterialTheme.typography.bodySmall,
          fontWeight = if (reach || added) FontWeight.Medium else null,
          maxLines = 1,
        )
      }
    }
    Spacer(Modifier.height(4.dp))
    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
      PillButton(
        tag = "pause",
        label = if (paused) "Resume" else "Pause",
        enabled = enabled,
        container = WearColors.Button,
        modifier = Modifier.width(62.dp),
        onClick = onPauseResume,
      ) {
        if (paused) RemoteIconView(RemoteIcon.Mic, WearColors.SignalText, 22.dp)
        else RemoteIconView(RemoteIcon.Pause, WearColors.Ink, 22.dp)
      }
      PillButton(
        tag = "bookmark",
        label = "Bookmark",
        enabled = enabled,
        container = WearColors.Button,
        outline = if (added) WearColors.Ok else null,
        modifier = Modifier.width(62.dp),
        onClick = onBookmark,
      ) {
        if (added) RemoteIconView(RemoteIcon.BookmarkFilled, WearColors.Ok, 22.dp)
        else RemoteIconView(RemoteIcon.Bookmark, WearColors.Ink, 22.dp)
      }
    }
    Spacer(Modifier.height(4.dp))
    PillButton(
      tag = "stop",
      label = "Stop",
      enabled = enabled,
      container = WearColors.Signal,
      modifier = Modifier.width(128.dp),
      height = 44.dp,
      onClick = onStop,
    ) {
      RemoteIconView(RemoteIcon.Stop, WearColors.SignalInk, 16.dp)
      Spacer(Modifier.width(8.dp))
      Text("Stop", color = WearColors.SignalInk, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
    }
  }
}

@Composable
private fun NotRecording(notice: Notice?) {
  Column(
    Modifier.fillMaxSize(),
    horizontalAlignment = Alignment.CenterHorizontally,
    verticalArrangement = Arrangement.Center,
  ) {
    Box(
      Modifier.size(34.dp).clip(RoundedCornerShape(9.dp)).background(WearColors.Signal),
      contentAlignment = Alignment.Center,
    ) {
      Text("S", color = WearColors.SignalInk, fontFamily = FontFamily.Serif, fontWeight = FontWeight.Bold, fontSize = 24.sp)
    }
    Spacer(Modifier.height(10.dp))
    Text(
      text = "Not recording",
      modifier = Modifier.testTag("title"),
      color = WearColors.Ink,
      style = MaterialTheme.typography.titleMedium,
      fontWeight = FontWeight.Bold,
      textAlign = TextAlign.Center,
    )
    Spacer(Modifier.height(4.dp))
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
      if (notice is Notice.Saved) {
        RemoteIconView(RemoteIcon.Check, WearColors.Ok, 14.dp)
        Text(RemoteStrings.SAVED, Modifier.testTag("line"), color = WearColors.Ok, style = MaterialTheme.typography.bodySmall)
      } else {
        RemoteIconView(RemoteIcon.Phone, WearColors.InkMuted, 14.dp)
        Text(
          RemoteStrings.START_ON_PHONE,
          Modifier.testTag("line"),
          color = WearColors.InkMuted,
          style = MaterialTheme.typography.bodySmall,
        )
      }
    }
  }
}

@Composable
private fun ConfirmStop(state: WatchState, nowMs: Long, timerStartMs: Long?, onCancel: () -> Unit, onConfirm: () -> Unit) {
  Column(
    Modifier.fillMaxSize(),
    horizontalAlignment = Alignment.CenterHorizontally,
    verticalArrangement = Arrangement.Center,
  ) {
    Box(Modifier.size(34.dp).clip(CircleShape).background(WearColors.Signal), contentAlignment = Alignment.Center) {
      RemoteIconView(RemoteIcon.Stop, WearColors.SignalInk, 14.dp)
    }
    Spacer(Modifier.height(10.dp))
    Text(
      RemoteStrings.STOP_AND_SAVE,
      Modifier.testTag("confirm-title"),
      color = WearColors.Ink,
      style = MaterialTheme.typography.titleMedium,
      fontWeight = FontWeight.Bold,
    )
    Spacer(Modifier.height(3.dp))
    val marks = WatchText.bookmarks(state.bookmarkCount)
    val summary = WatchText.time(RemoteController.shownMs(state, timerStartMs, nowMs)) + if (marks.isEmpty()) "" else " · $marks"
    Text(summary, Modifier.testTag("confirm-summary"), color = WearColors.InkMuted, style = MaterialTheme.typography.bodySmall)
    Spacer(Modifier.height(18.dp))
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
      PillButton("cancel", "Cancel", true, WearColors.Button, Modifier.width(64.dp), onClick = onCancel) {
        RemoteIconView(RemoteIcon.Close, WearColors.Ink, 22.dp)
      }
      PillButton("confirm", "Stop and save", true, WearColors.Signal, Modifier.width(64.dp), onClick = onConfirm) {
        RemoteIconView(RemoteIcon.Check, WearColors.SignalInk, 22.dp)
      }
    }
  }
}

/** A pill-shaped button at least 48 dp tall (SCR-562 W1), built on foundation so it needs no Material button API. */
@Composable
private fun PillButton(
  tag: String,
  label: String,
  enabled: Boolean,
  container: Color,
  modifier: Modifier = Modifier,
  outline: Color? = null,
  height: androidx.compose.ui.unit.Dp = 48.dp,
  onClick: () -> Unit,
  content: @Composable RowScope.() -> Unit,
) {
  val shape = RoundedCornerShape(50)
  Row(
    modifier
      .defaultMinSize(minHeight = height)
      .height(height)
      .alpha(if (enabled) 1f else 0.3f)
      .clip(shape)
      .background(container, shape)
      .let { if (outline != null) it.border(2.dp, outline, shape) else it }
      .clickable(enabled = enabled, onClick = onClick)
      .semantics(mergeDescendants = true) {
        contentDescription = label
        role = Role.Button
      }
      .testTag(tag),
    horizontalArrangement = Arrangement.Center,
    verticalAlignment = Alignment.CenterVertically,
    content = content,
  )
}
