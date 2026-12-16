import { known } from '../compat/known';
import {
  aiTasks,
  aiWheres,
  recordingAiTasks,
  type AiSettingsView,
  type RecordingAiView,
} from './AiApi';

// Each reply is parsed JSON, so each closed set goes through `known` before any screen sees it.
export function readAiSettings(reply: AiSettingsView): AiSettingsView {
  // A reply without tasks (an empty body in a header test) has none to read.
  const tasks = reply.tasks ?? [];
  return {
    ...reply,
    tasks: tasks.map((task) => ({
      ...task,
      task: known(aiTasks, task.task),
      where: task.where === null ? null : known(aiWheres, task.where),
      fallbackWhere: task.fallbackWhere === null ? null : known(aiWheres, task.fallbackWhere),
    })),
  };
}

export function readRecordingAi(reply: RecordingAiView): RecordingAiView {
  return {
    ...reply,
    tasks: reply.tasks.map((task) => ({
      ...task,
      task: known(recordingAiTasks, task.task),
      where: known(aiWheres, task.where),
    })),
    regenerate: {
      ...reply.regenerate,
      options: reply.regenerate.options.map((option) => ({
        ...option,
        where: known(aiWheres, option.where),
      })),
    },
  };
}
