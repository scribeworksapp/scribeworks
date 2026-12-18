import type { LocalRecording } from '../../core/recordings/types';
import { engineModelName } from '../../models/engineModel';

export interface TranscribedOn {
  // Shown at the end of the row; none when `onServer` says it in the line.
  deviceLabel: string;
  modelLabel: string;
  whenLabel: string;
  // The server wrote the lines: the line says so and there is no device label.
  onServer?: boolean;
}

// Which model wrote the lines, and where. The server's own answer wins over the name the person picked, because the
// server may have used another model.
export function transcribedOn(
  rec: Pick<LocalRecording, 'transcribeOn' | 'server' | 'engine'>,
  whenLabel: string,
): TranscribedOn {
  if (rec.transcribeOn) {
    return {
      deviceLabel: '',
      modelLabel: rec.server?.modelLabel ?? rec.transcribeOn.modelLabel,
      whenLabel,
      onServer: true,
    };
  }
  return { deviceLabel: 'This phone', modelLabel: engineModelName(rec.engine), whenLabel };
}
