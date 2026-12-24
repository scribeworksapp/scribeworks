import type { LiveConnection, LiveConnectionOptions } from '@scribeworks/core';
import type { AudioDecoder } from '../core/audio/AudioDecoder';
import type { NearbyDevicesStore } from '../core/devices/NearbyDevicesStore';
import type { CardPermission } from '../core/recorder/CardPermission';
import type { LockStartSetup } from '../core/recorder/LockStartSetup';
import type { MicSource } from '../core/recorder/MicSource';
import type { Pipeline, Stage } from '../core/pipeline/Pipeline';
import type { RecordingsRepo } from '../core/recordings/RecordingsRepo';
import type { SessionStore } from '../core/session/SessionStore';
import type { SetupStore } from '../core/setup/types';
import type { Permissions } from '../core/permissions/types';
import type { DeviceDiscovery, DeviceSourcesRegistry } from '../core/sources/DeviceSource';
import type { SpeakerRerun } from '../core/speakers/SpeakerRerun';
import type { SpeakerRetry } from '../core/speakers/SpeakerRetry';
import type { SpeakerSettings } from '../core/speakers/SpeakerSettings';
import type { SpeakerWindowStore } from '../core/speakers/SpeakerWindowStore';
import type { PendingNames } from '../core/speakers/PendingNames';
import type { SpeakersApi } from '../core/speakers/SpeakersApi';
import type { SourcesRegistry } from '../core/sources/types';
import type { ModelDownloads, ModelStore } from '../core/transcribe/ModelStore';
import type { PowerPolicy } from '../core/transcribe/PowerPolicy';
import type { Transcriber } from '../core/transcribe/Transcriber';
import type { RecordingsApi } from '../core/upload/RecordingsApi';
import type { HapticsSettings } from '../core/haptics/HapticsSettings';
import type { UploadSettings } from '../core/upload/UploadSettings';
import type { LockCardPresenter } from '../core/lockedSync/LockCardPresenter';
import type { HeadStartRunner } from '../core/headStart/HeadStart';
import type { HeadStartSettings } from '../core/headStart/HeadStartSettings';
import type { LockedSyncSettings } from '../core/lockedSync/LockedSyncSettings';
import type { ThermalPolicy } from '../core/transcribe/ThermalPolicy';
import type { MobileDataOnce } from '../core/upload/MobileDataOnce';
import type { LockedSyncNative } from '../../modules/lock-card';
import type { VocabularyStore } from '../core/vocabulary/VocabularyStore';
import type { ImproveTranscriptionApi } from '../core/account/ImproveTranscriptionApi';
import type { ServerTranscriptionSettingsStore } from '../core/transcription/ServerTranscriptionSettings';
import type { TranscriptionApi } from '../core/transcription/TranscriptionApi';
import type { TranscriptionOptionsStore } from '../core/transcription/TranscriptionOptionsStore';
import type { AdminSetupApi } from '../core/admin/AdminSetupApi';
import type { AiApi } from '../core/ai/AiApi';
import type { AccountApi } from '../account/httpAccountApi';
import type { AgentsApi } from '../agents/agentsApi';
import type { VoicePrintStore } from '../core/voice/VoicePrintStore';
import type { VoiceProfileApi } from '../core/voice/VoiceProfileApi';
import type { WebhooksApi } from '../core/webhooks/WebhooksApi';
import type { AuthHeaderSource } from '../auth/AuthHeaderSource';
import type { EntraSignIn } from '../signIn/entra/EntraSignIn';
import type { EntraTokenStore } from '../signIn/entra/EntraTokenStore';

// Everything a screen or the pipeline reaches through useServices().
export interface Services {
  repo: RecordingsRepo;
  api: RecordingsApi;
  speakers: SpeakersApi;
  pendingNames: PendingNames;
  webhooks: WebhooksApi;
  // The account's Help improve transcription switch (SCR-1425 C2).
  improveTranscription: ImproveTranscriptionApi;
  // Server transcription (SCR-1557): the server's calls, this person's own choice, and what the server offers them.
  transcriptionApi: TranscriptionApi;
  serverTranscriptionSettings: ServerTranscriptionSettingsStore;
  transcriptionOptions: TranscriptionOptionsStore;
  agents: AgentsApi;
  // The Settings account section's calls: how this phone signed in, its own row, and ending its session.
  account: AccountApi;
  // The server's AI settings and a recording's AI card, read-only (SCR-6).
  ai: AiApi;
  // The admin-only setup calls: what the first admin still has to set up, sign-up settings and quick AI setup (SCR-1132).
  adminSetup: AdminSetupApi;
  session: SessionStore;
  entraSignIn: EntraSignIn;
  entraTokens: EntraTokenStore;
  authHeaders: AuthHeaderSource;
  transcriber: Transcriber;
  decoder: AudioDecoder;
  power: PowerPolicy;
  models: ModelStore;
  uploadSettings: UploadSettings;
  // The app switch for haptics (SCR-1133 D8).
  hapticsSettings: HapticsSettings;
  nearbyDevices: NearbyDevicesStore;
  deviceSources: DeviceSourcesRegistry;
  deviceDiscovery: DeviceDiscovery;
  sources: SourcesRegistry;
  pipeline: Pipeline;
  // First-run setup state (SCR-1132), and the microphone, notification and background permissions.
  setup: SetupStore;
  permissions: Permissions;
  // The phone mic's recording session, and whether the lock-screen card can show; one instance per JS runtime.
  mic: MicSource;
  cardPermission: CardPermission;
  // The lock-screen start setup page's service (SCR-558).
  lockStart: LockStartSetup;
  transcribeStage: Stage;
  uploadStage: Stage;
  // After upload: waits for the server's lines of a row it transcribes (SCR-1557).
  serverStage: Stage;
  // Finding speakers on the phone: the diarize stage (before transcription), its models, the on/off setting, the saved
  // window results and the People re-run.
  diarizeStage: Stage;
  speakerModels: ModelDownloads;
  speakerSettings: SpeakerSettings;
  speakerWindows: SpeakerWindowStore;
  speakerRerun: SpeakerRerun;
  // Try again after the phone gave up on speakers (D15).
  speakerRetry: SpeakerRetry;
  // The last synced vocabulary (C-V7), kept on the phone.
  vocabularyStore: VocabularyStore;
  // Fetches the merged vocabulary and saves it to vocabularyStore when its stamp changed. Resolves when done.
  syncVocabulary: () => Promise<void>;
  // The signed-in person's own voice profile, and the copy of their print this phone holds (SCR-1027).
  voiceProfile: VoiceProfileApi;
  voicePrints: VoicePrintStore;
  // Fetches the print when the server's version differs and saves it, or clears it. Resolves when done; never throws.
  syncVoicePrint: () => Promise<void>;
  // Locked sync (SCR-560): the native background windows, their settings, the phone's heat, the recordings let out over
  // mobile data once, and the words of the lock-screen card.
  lockedSync: LockedSyncNative;
  lockedSyncSettings: LockedSyncSettings;
  // Processing during a recording (SCR-1131): the switch in Settings, and what the steps after Stop ask for.
  headStartSettings: HeadStartSettings;
  headStarts: HeadStartRunner;
  thermal: ThermalPolicy;
  mobileDataOnce: MobileDataOnce;
  lockCardPresenter: LockCardPresenter;
  // Opens a connection to the server's live hub (contract L4); specs pass createFakeLiveConnection.
  live: (options: LiveConnectionOptions) => LiveConnection;
}
