import type { AudioDecoder } from '../core/audio/AudioDecoder';
import { audioDecodeNative } from '../../modules/audio-decode';
import { createNativeAudioDecoder } from '../audio/nativeAudioDecoder';

export function createDecoder(): AudioDecoder {
  return createNativeAudioDecoder({
    open: (uri, fromMs) => audioDecodeNative().open(uri, fromMs),
    read: (id, chunkMs) => audioDecodeNative().read(id, chunkMs),
    close: (id) => audioDecodeNative().close(id),
  });
}
