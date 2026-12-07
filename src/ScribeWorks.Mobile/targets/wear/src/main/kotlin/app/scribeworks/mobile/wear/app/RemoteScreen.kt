package app.scribeworks.mobile.wear.app

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.wear.compose.material3.TimeSource
import androidx.wear.compose.material3.TimeTextDefaults
import app.scribeworks.mobile.wear.LinkState
import app.scribeworks.mobile.wear.PhoneLink
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow

/** Emits once a second, for as long as the screen is on. */
val SecondTicks: Flow<Unit> = flow {
  while (true) {
    delay(1_000)
    emit(Unit)
  }
}

/**
 * The app screen: [PhoneLink] state in, commands out. The time counts on the watch from the state's start (the phone sends
 * no tick), so [now] and [ticks] decide when it moves, and [timeSource] decides what the clock at the top shows.
 */
@Composable
fun RemoteScreen(
  link: PhoneLink,
  now: () -> Long = System::currentTimeMillis,
  timeSource: TimeSource = TimeTextDefaults.rememberTimeSource(TimeTextDefaults.timeFormat()),
  ticks: Flow<Unit> = SecondTicks,
) {
  val linkState by link.state.collectAsState()
  val scope = rememberCoroutineScope()
  val controller = remember(link) { RemoteController(link, scope) }
  val haptic = LocalHapticFeedback.current

  var tick by remember { mutableIntStateOf(0) }
  LaunchedEffect(ticks) { ticks.collect { tick += 1 } }
  val nowMs = tick.let { now() }

  val state = (linkState as? LinkState.Connected)?.state
  // One reading of the clock for each state that arrives: the timer starts from it (C1), and a Stop prompt left open for
  // an ended recording closes.
  LaunchedEffect(state) { state?.let { controller.onPhoneState(it, now()) } }
  fun withHaptic(action: () -> Unit) = {
    haptic.performHapticFeedback(HapticFeedbackType.LongPress)
    action()
  }

  RemoteContent(
    link = linkState,
    nowMs = nowMs,
    notice = controller.notice,
    confirming = controller.isConfirming(state),
    timeSource = timeSource,
    onPauseResume = withHaptic { state?.let(controller::pauseOrResume) },
    onBookmark = withHaptic { state?.let(controller::bookmark) },
    onStop = { state?.let(controller::requestStop) },
    onCancelStop = { controller.cancelStop() },
    onConfirmStop = withHaptic { state?.let(controller::confirmStop) },
    timerStartMs = controller.timerStartMs,
  )
}
