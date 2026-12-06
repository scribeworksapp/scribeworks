package expo.modules.lockcard

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import com.facebook.react.ReactApplication
import com.facebook.react.ReactInstanceEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import com.facebook.react.jstasks.HeadlessJsTaskEventListener
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runInterruptible

/**
 * A worker window (D14). WorkManager runs [doWork] on a background thread when the schedule's constraint holds. It opens
 * the window through [Windows.openWorker] (null: one is already open, so do nothing), starts the JS task
 * `ScribeWorksLockedSync` in this process (starting the React host if the process came up cold, as
 * `HeadlessJsTaskService` does), and holds the window until JS calls `end`, the task finishes, or [LIMIT_MS] passes.
 * It never starts a foreground service. The next window is JS's own `schedule` call.
 */
class SyncWindowWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
  override suspend fun doWork(): Result {
    // The blocking wait is off the main thread; the task itself is started on it. When WorkManager stops the worker
    // (constraint lost, quota, app update) the coroutine is cancelled, runInterruptible interrupts the waiting thread,
    // and WindowRun closes the window with `limit` before the cancellation propagates.
    runInterruptible(Dispatchers.IO) {
      WindowRun().run(LIMIT_MS) { finish, fail ->
        // A failed start is on the UI thread: postGuarded sends it to `fail` (close as `limit`) instead of crashing the app.
        postGuarded(UiThreadUtil::runOnUiThread, fail) { startTask(finish, fail) }
      }
    }
    return Result.success()
  }

  private fun startTask(finish: () -> Unit, fail: (Throwable) -> Unit) {
    val host = (applicationContext as ReactApplication).reactHost ?: error("ReactHost is not initialized")
    val current = host.currentReactContext
    if (current != null) {
      invoke(current, finish, fail)
    } else {
      host.addReactInstanceEventListener(
        object : ReactInstanceEventListener {
          override fun onReactContextInitialized(context: ReactContext) {
            host.removeReactInstanceEventListener(this)
            // Runs on whatever thread React uses to announce the context, not the one that called startTask.
            postGuarded(UiThreadUtil::runOnUiThread, fail) { invoke(context, finish, fail) }
          }
        },
      )
      host.start()
    }
  }

  // On the UI thread.
  private fun invoke(context: ReactContext, finish: () -> Unit, fail: (Throwable) -> Unit) {
    val taskContext = HeadlessJsTaskContext.getInstance(context)
    var taskId = -1
    val listener = object : HeadlessJsTaskEventListener {
      override fun onHeadlessJsTaskStart(taskId: Int) {}

      override fun onHeadlessJsTaskFinish(finished: Int) {
        if (finished != taskId) return
        taskContext.removeTaskEventListener(this)
        finish()
      }
    }
    taskContext.addTaskEventListener(listener)
    try {
      taskId = taskContext.startTask(HeadlessJsTaskConfig(TASK_NAME, Arguments.createMap(), TASK_TIMEOUT_MS, true))
    } catch (e: Throwable) {
      taskContext.removeTaskEventListener(listener)
      fail(e)
    }
  }

  companion object {
    const val TASK_NAME = "ScribeWorksLockedSync"
    const val LIMIT_MS = 9 * 60 * 1000L

    // A little over the latch's limit, so a close at the limit reports `limit`, not the task's own timeout as `done`.
    private const val TASK_TIMEOUT_MS = LIMIT_MS + 5_000L
  }
}
