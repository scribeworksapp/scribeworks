/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories are hoisted above the imports, so they load modules with require(). */
// Jest setup for screen specs: every native module the app uses gets a fake here, so specs run without a device. A
// native module added later gets its fake here too.
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    expoConfig: {
      name: 'ScribeWorks',
      slug: 'scribeworks',
      scheme: 'scribeworks',
      version: '0.0.0',
    },
  },
}));

// Fakes for the native packages a screen could import. Each is a jest.fn() surface with sensible defaults; a spec
// configures it with jest.mocked(...) and never edits this file. Pure-JS packages (@noble/*, node-forge) need none.
jest.mock('expo-audio', () => {
  const permission = { status: 'granted', granted: true, canAskAgain: true, expires: 'never' };
  const recorder = {
    isRecording: false,
    uri: null as string | null,
    prepareToRecordAsync: jest.fn(async () => undefined),
    record: jest.fn(),
    stop: jest.fn(async () => undefined),
    getStatus: jest.fn(() => ({ isRecording: false, durationMillis: 0, metering: -160 })),
  };
  const player = {
    playing: false,
    currentTime: 0,
    duration: 0,
    play: jest.fn(),
    pause: jest.fn(),
    seekTo: jest.fn(async () => undefined),
    remove: jest.fn(),
    replace: jest.fn(),
  };
  return {
    RecordingPresets: { HIGH_QUALITY: {} },
    AudioModule: { requestRecordingPermissionsAsync: jest.fn(async () => permission) },
    requestRecordingPermissionsAsync: jest.fn(async () => permission),
    getRecordingPermissionsAsync: jest.fn(async () => permission),
    setAudioModeAsync: jest.fn(async () => undefined),
    useAudioRecorder: jest.fn(() => recorder),
    useAudioRecorderState: jest.fn(() => ({
      isRecording: false,
      durationMillis: 0,
      metering: -160,
    })),
    useAudioPlayer: jest.fn(() => player),
    useAudioPlayerStatus: jest.fn(() => ({ playing: false, currentTime: 0, duration: 0 })),
    createAudioPlayer: jest.fn(() => player),
  };
});
// The lock-card recorder and the locked-sync windows: in-memory fakes, which a spec configures through
// jest.mocked(lockCardNative) and jest.mocked(lockedSyncNative).
jest.mock('./modules/lock-card', () => {
  const { createFakeLockCard } = require('./src/core/recorder/fakeLockCard');
  const { createFakeLockedSync } = require('./src/core/lockedSync/fakeLockedSync');
  const fake = createFakeLockCard();
  const lockedSync = createFakeLockedSync();
  return { lockCardNative: jest.fn(() => fake), lockedSyncNative: jest.fn(() => lockedSync) };
});
jest.mock('expo-secure-store', () => {
  const values = new Map<string, string>();
  return {
    AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1,
    WHEN_UNLOCKED: 5,
    getItemAsync: jest.fn<Promise<string | null>, [string, unknown?]>(
      async (key) => values.get(key) ?? null,
    ),
    getItem: jest.fn<string | null, [string, unknown?]>((key) => values.get(key) ?? null),
    setItemAsync: jest.fn<Promise<void>, [string, string, unknown?]>(async (key, value) => {
      values.set(key, value);
    }),
    setItem: jest.fn<void, [string, string, unknown?]>((key, value) => {
      values.set(key, value);
    }),
    deleteItemAsync: jest.fn<Promise<void>, [string, unknown?]>(async (key) => {
      values.delete(key);
    }),
  };
});
jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
// reanimated's own mock (react-native-reanimated/mock) starts the real library, whose JS module throws under jest
// unless jest.config.js uses reanimated's resolver, so this is a small fake: animations finish at once and style
// hooks return the style as it is. Reduce Motion is off; a spec turns it on with jest.mocked(useReducedMotion).
jest.mock('react-native-reanimated', () => {
  const RN = require('react-native');
  const layoutAnimation = (): Record<string, unknown> => {
    const animation: Record<string, unknown> = {};
    for (const method of ['duration', 'delay', 'easing', 'springify', 'damping', 'withCallback'])
      animation[method] = () => animation;
    return animation;
  };
  const Animated = {
    View: RN.View,
    Text: RN.Text,
    Image: RN.Image,
    ScrollView: RN.ScrollView,
    FlatList: RN.FlatList,
    createAnimatedComponent: <T>(component: T) => component,
  };
  const finish = (value: unknown, _config?: unknown, callback?: (finished: boolean) => void) => {
    callback?.(true);
    return value;
  };
  return {
    __esModule: true,
    default: Animated,
    ...Animated,
    useSharedValue: <T>(initial: T) => ({ value: initial }),
    useDerivedValue: (compute: () => unknown) => ({ value: compute() }),
    useAnimatedStyle: (compute: () => unknown) => compute(),
    useAnimatedProps: (compute: () => unknown) => compute(),
    useAnimatedReaction: jest.fn(),
    useReducedMotion: jest.fn(() => false),
    withTiming: finish,
    withSpring: finish,
    withDelay: (_delay: number, value: unknown) => value,
    withSequence: (...values: unknown[]) => values[values.length - 1],
    withRepeat: (value: unknown) => value,
    cancelAnimation: jest.fn(),
    runOnJS: <T>(fn: T) => fn,
    runOnUI: <T>(fn: T) => fn,
    interpolate: (x: number, input: number[], output: number[]) => {
      const above = input.findIndex((v) => x <= v);
      const i =
        above === -1 ? input.length - 2 : Math.max(0, Math.min(input.length - 2, above - 1));
      const t = (x - input[i]) / (input[i + 1] - input[i]);
      return output[i] + (output[i + 1] - output[i]) * Math.max(0, Math.min(1, t));
    },
    Extrapolation: { CLAMP: 'clamp', EXTEND: 'extend', IDENTITY: 'identity' },
    FadeIn: layoutAnimation(),
    FadeOut: layoutAnimation(),
    FadeInDown: layoutAnimation(),
    FadeInUp: layoutAnimation(),
    LinearTransition: layoutAnimation(),
  };
});
jest.mock('react-native-gesture-handler', () => {
  require('react-native-gesture-handler/jestSetup');
  return jest.requireActual('react-native-gesture-handler');
});
jest.mock('@gorhom/bottom-sheet', () => require('@gorhom/bottom-sheet/mock'));
jest.mock('expo-haptics', () => ({
  ImpactFeedbackStyle: {
    Light: 'light',
    Medium: 'medium',
    Heavy: 'heavy',
    Soft: 'soft',
    Rigid: 'rigid',
  },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
  impactAsync: jest.fn(async () => undefined),
  notificationAsync: jest.fn(async () => undefined),
  selectionAsync: jest.fn(async () => undefined),
}));
jest.mock('expo-web-browser', () => ({
  openAuthSessionAsync: jest.fn(async () => ({ type: 'cancel' })),
  openBrowserAsync: jest.fn(async () => ({ type: 'dismiss' })),
  maybeCompleteAuthSession: jest.fn(() => ({ type: 'failed' })),
}));
jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  CryptoEncoding: { BASE64: 'base64', HEX: 'hex' },
  getRandomBytes: jest.fn((size: number) => new Uint8Array(size)),
  getRandomBytesAsync: jest.fn(async (size: number) => new Uint8Array(size)),
  randomUUID: jest.fn(() => '00000000-0000-4000-8000-000000000000'),
  digestStringAsync: jest.fn(async () => ''),
}));
jest.mock('expo-device', () => ({
  deviceName: 'Test phone',
  modelName: 'Pixel 9',
  osName: 'Android',
  isDevice: false,
}));
jest.mock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn(async () => ({ canceled: true, assets: null })),
}));
jest.mock('expo-file-system', () => {
  // Like the real API: a Directory or File is built from uri parts joined with a slash.
  const joinUri = (parts: (string | { uri: string })[]) =>
    parts
      .map((part) => (typeof part === 'string' ? part : part.uri))
      .reduce((joined, next) => `${joined.replace(/\/$/, '')}/${next}`);
  // expo-file-system 58: File copy/move/write are async on Android. They settle on a later tick, so a call
  // that isn't awaited finds nothing done (SCR-353). `settled` lists what has finished, for a spec to read.
  const laterTick = (work: () => void) =>
    new Promise<void>((resolve) =>
      setImmediate(() => {
        work();
        resolve();
      }),
    );
  class FakeFile {
    static settled: string[] = [];
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = joinUri(parts);
    }
    exists = false;
    size = 0;
    create = jest.fn();
    write = jest.fn(() => laterTick(() => undefined));
    delete = jest.fn();
    copy = jest.fn((target: FakeFile) =>
      laterTick(() => {
        target.exists = true;
        target.size = 1234;
        FakeFile.settled.push(`copy ${this.uri} -> ${target.uri}`);
      }),
    );
    move = jest.fn((target: FakeFile) =>
      laterTick(() => {
        target.exists = true;
        FakeFile.settled.push(`move ${this.uri} -> ${target.uri}`);
      }),
    );
    bytes = jest.fn(async () => new Uint8Array());
    text = jest.fn(async () => '');
  }
  class FakeDirectory {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = joinUri(parts);
    }
    exists = false;
    create = jest.fn();
    delete = jest.fn();
    list = jest.fn(() => []);
  }
  return {
    File: FakeFile,
    Directory: FakeDirectory,
    Paths: {
      document: new FakeDirectory('file:///document/'),
      cache: new FakeDirectory('file:///cache/'),
    },
  };
});
jest.mock('expo-sqlite', () => {
  const database = {
    execAsync: jest.fn(async () => undefined),
    runAsync: jest.fn(async () => ({ changes: 0, lastInsertRowId: 0 })),
    getAllAsync: jest.fn(async () => []),
    getFirstAsync: jest.fn(async () => null),
    withTransactionAsync: jest.fn(async (task: () => Promise<void>) => task()),
    closeAsync: jest.fn(async () => undefined),
  };
  return {
    openDatabaseAsync: jest.fn(async () => database),
    SQLiteProvider: ({ children }: { children: unknown }) => children,
    useSQLiteContext: jest.fn(() => database),
  };
});
jest.mock('expo-battery', () => ({
  BatteryState: { UNKNOWN: 0, UNPLUGGED: 1, CHARGING: 2, FULL: 3 },
  getBatteryLevelAsync: jest.fn(async () => 1),
  getBatteryStateAsync: jest.fn(async () => 2),
  addBatteryLevelListener: jest.fn(() => ({ remove: jest.fn() })),
  addBatteryStateListener: jest.fn(() => ({ remove: jest.fn() })),
}));
jest.mock('expo-share-intent', () => ({
  ShareIntentProvider: ({ children }: { children: unknown }) => children,
  useShareIntent: jest.fn(() => ({
    hasShareIntent: false,
    shareIntent: { files: null, text: null, webUrl: null, type: null },
    resetShareIntent: jest.fn(),
    error: null,
  })),
  useShareIntentContext: jest.fn(() => ({
    hasShareIntent: false,
    shareIntent: { files: null, text: null, webUrl: null, type: null },
    resetShareIntent: jest.fn(),
    error: null,
  })),
  getShareExtensionKey: jest.fn(() => 'scribeworksShareKey'),
}));
jest.mock('./modules/share-referrer', () => ({
  getShareReferrer: jest.fn(async () => null),
}));
jest.mock('@react-native-community/netinfo', () =>
  require('@react-native-community/netinfo/jest/netinfo-mock.js'),
);
jest.mock('react-native-ble-plx', () => {
  const manager = {
    state: jest.fn(async () => 'PoweredOn'),
    onStateChange: jest.fn(() => ({ remove: jest.fn() })),
    startDeviceScan: jest.fn(async () => undefined),
    stopDeviceScan: jest.fn(async () => undefined),
    connectToDevice: jest.fn(),
    cancelDeviceConnection: jest.fn(async () => undefined),
    destroy: jest.fn(async () => undefined),
  };
  return {
    BleManager: jest.fn(() => manager),
    State: { PoweredOn: 'PoweredOn', PoweredOff: 'PoweredOff', Unauthorized: 'Unauthorized' },
    BleError: class BleError extends Error {},
  };
});
jest.mock('react-native-sherpa-onnx/stt', () => ({
  createSTT: jest.fn(async () => ({
    instanceId: 'stt-1',
    transcribeSamples: jest.fn(async () => ({ text: '', tokens: [], timestamps: [], lang: 'en' })),
    destroy: jest.fn(async () => undefined),
  })),
}));
jest.mock('react-native-sherpa-onnx', () => ({}));
jest.mock('react-native-sherpa-onnx/diarization', () => ({
  SampleBuffer: jest.fn(() => ({
    id: 'buffer-1',
    appendBase64: jest.fn(async () => 0),
    append: jest.fn(async () => 0),
    loadWav: jest.fn(async () => ({ numSamples: 0, sampleRate: 16000 })),
    release: jest.fn(async () => undefined),
  })),
  diarizeBuffer: jest.fn(async () => ({ turns: [], numSpeakers: 0, sampleRate: 16000 })),
  diarizeSamples: jest.fn(async () => ({ turns: [], numSpeakers: 0, sampleRate: 16000 })),
  diarizeFile: jest.fn(async () => ({ turns: [], numSpeakers: 0, sampleRate: 16000 })),
  cancelDiarization: jest.fn(async () => undefined),
  createExtractor: jest.fn(async () => ({ handle: 'extractor-1', dim: 192 })),
  computeEmbedding: jest.fn(async () => []),
  computeEmbeddingFromBuffer: jest.fn(async () => []),
  release: jest.fn(async () => undefined),
  speakerCentroids: jest.fn(async () => new Map()),
  getProcessMemory: jest.fn(async () => ({ currentBytes: 0, peakBytes: 0, nativeHeapBytes: -1 })),
}));
