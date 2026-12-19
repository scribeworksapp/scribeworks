// Contract C6: the root testID of every v1 screen. A screen's root view carries its id, and the routes test asserts
// only these, so a task that replaces a placeholder screen keeps the id on its new root view.
export const screenTestIds = {
  signIn: 'screen-p1-sign-in',
  recordings: 'screen-p2-recordings',
  record: 'screen-p3-record',
  recording: 'screen-p4-recording',
  sources: 'screen-p5-sources',
  settings: 'screen-p6-settings',
  plaudConnect: 'screen-p7-plaud-connect',
  plaudDevice: 'screen-p8-plaud-device',
  shared: 'screen-p9-shared',
  sharedRecording: 'screen-p13-shared-recording',
  vocabulary: 'screen-p11-vocabulary',
  lockStart: 'screen-lock-start',
  buttons: 'screen-buttons',
  setup: 'screen-setup',
  settingsGroup: 'screen-settings-group',
} as const;

// The sections P6 (Settings) is made of; each section's root view carries its id.
export const settingsSectionTestIds = {
  account: 'section-settings-account',
  transcription: 'section-settings-transcription',
  upload: 'section-settings-upload',
  cleanup: 'section-settings-cleanup',
  lockedSync: 'section-settings-locked-sync',
  recording: 'section-settings-recording',
  integrations: 'section-settings-integrations',
  agents: 'section-settings-agents',
  serverTranscription: 'section-settings-server-transcription',
} as const;

// SCR-1557: the sheets and dialogs of server transcription, by the id their root view carries.
export const serverTranscriptionTestIds = {
  modelSheet: 'sheet-server-model',
  cloudConsentSheet: 'sheet-cloud-consent',
  downloadFirstDialog: 'dialog-download-first',
} as const;
