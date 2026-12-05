// The audio-decode native module. Import it from here, never `requireNativeModule`; the app talks to it through
// src/audio/nativeAudioDecoder.ts.
export * from './src/AudioDecode.types';
export { audioDecodeNative } from './src/AudioDecodeModule';
