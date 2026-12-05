// What the native module answers on both platforms. `data` is base64 of little-endian float32 samples (16 kHz mono).
export interface NativeChunk {
  startMs: number;
  data: string;
}

export interface AudioDecodeNative {
  // Rejects with code ERR_UNSUPPORTED_AUDIO when the file has no audio track or the format can't be decoded.
  open(uri: string, fromMs: number): Promise<string>;
  // The next chunk of about chunkMs, or null at the end of the file.
  read(id: string, chunkMs: number): Promise<NativeChunk | null>;
  close(id: string): Promise<void>;
}

export const UNSUPPORTED_AUDIO_CODE = 'ERR_UNSUPPORTED_AUDIO';
