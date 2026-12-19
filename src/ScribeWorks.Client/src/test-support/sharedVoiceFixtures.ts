import type {
  AdminSharedView,
  SharedConsentBlock,
  SharedNamedView,
  SharedVoiceView,
} from '../api/voiceProfileTypes';

// Typed samples of the shared-matching parts of the pages, written out from the goldens in src/contracts/voice-profiles
// (the golden test checks that they match). Specs use them to mount a component in each state without a server.

export const sharedConsent: SharedConsentBlock = {
  version: 'shared-1',
  title: "Be named in your colleagues' recordings",
  intro:
    "Your voice profile names you in your own recordings. Sign here to let ScribeWorks use the same voice print, a biometric identifier, in your colleagues' recordings too. You don't need to read the passages again.",
  paragraphs: [
    "What it's for: to label you in your own transcripts, and to put your name on your voice in recordings made by anyone on this server. It's never used to sign you in, and it's never sold or given to anyone.",
    'Who will know: everyone who can open one of those recordings sees your name in it, and can tell that you have a voice profile. Your name also appears in its summaries, exports and anything else made from the transcript.',
    'Whose recordings: everyone with an account on scribe.example.com, 14 people today. People who join later are included. If your admin turns this off and on again, your choice still counts.',
    "Where it's kept: on scribe.example.com and on your own phones signed in to it, never on a colleague's phone. The sample audio is deleted as soon as the print is made.",
    'Changing your mind: in Settings › Voice profile you can go back to your own recordings only, or delete the profile. Either one stops the matching at once. If you do neither, the print is deleted 12 months after you last sign in.',
  ],
  createIntro:
    'ScribeWorks will make a voice print from a short sample of your voice. A voice print is a biometric identifier: a set of numbers that describes how you sound, not a recording.',
  tickLabel: 'I agree to being named in recordings made by anyone on this server',
  residenceLabel:
    "I live and work outside the EU or EEA, the UK, Switzerland, Illinois, Texas, Washington or Colorado, and I'll go back to My recordings only if that changes",
  residenceHelp: "If you can't tick this one, choose My recordings only.",
  signLabel: 'Type your full name to sign',
  agreeLabel: 'Sign',
  policyUrl: 'https://scribe.example.com/retention-policy',
  lawUrl: 'https://docs.scribeworks.app/admin/voice-profiles-law/',
};

export const sharedNamed: SharedNamedView = {
  label: "Named in 14 colleagues' recordings",
  detailLabel: 'Made by 4 people since 21 Dec 2026. You can open 3 of them:',
  removeLabel: 'Also take my name off the 14 recordings where my voice was matched',
  recordings: [
    {
      id: '0b6d2f1c-7a34-4e58-9c10-3d5e8a7f2b64',
      title: 'Product rollout: pilot moves to Monday',
    },
    {
      id: '5c8e1a90-2f47-4d36-8b5a-1e9d0c7a3f28',
      title: 'Design review',
    },
    {
      id: 'a1f37d52-6c80-4b9e-a2d4-7e3b9c5f0d16',
      title: 'Q1 planning',
    },
  ],
};

export const sharedOwn: SharedVoiceView = {
  state: 'own',
  ownLabel: "Nobody else's recordings are compared with your voice.",
  everyoneLabel:
    "You'd be named when you speak in a colleague's recording. You sign for this first.",
  noticeLabel: null,
  named: null,
  consent: sharedConsent,
};

export const sharedEveryone: SharedVoiceView = {
  state: 'everyone',
  ownLabel: "Nobody else's recordings are compared with your voice.",
  everyoneLabel: 'Yours, and recordings made by the 13 other people here today.',
  noticeLabel: null,
  named: sharedNamed,
  consent: sharedConsent,
};

export const sharedPaused: SharedVoiceView = {
  state: 'paused',
  ownLabel: "Nobody else's recordings are compared with your voice.",
  everyoneLabel: 'Yours, and recordings made by the 13 other people here today.',
  noticeLabel:
    "Paused. Your admin has turned shared matching off, so you're named in your own recordings only. Your choice starts again if they turn it back on.",
  named: null,
  consent: sharedConsent,
};

// The server has no golden for this state: it is the own sample with the notice its contract names.
export const sharedNeedsConsent: SharedVoiceView = {
  ...sharedOwn,
  state: 'needs_consent',
  noticeLabel:
    "What you signed for everyone's recordings has changed. You're named in your own recordings only until you sign again.",
};

export const adminSharedOn: AdminSharedView = {
  enabled: true,
  places: [
    'EU and EEA',
    'United Kingdom',
    'Switzerland',
    'Illinois',
    'Texas',
    'Washington',
    'Colorado',
  ],
  checklist: [
    "Our retention policy says profiles can also name people in colleagues' recordings",
    "We tell people in meetings that voices may be compared with colleagues' voice profiles",
    "We've done an impact assessment for this, or checked that we don't need one",
    "We've read the shared matching part of Voice profiles and the law",
  ],
  coversLabel: 'Every recording on this server',
  turnedOnLabel: 'Turned on by Mara Okafor, Mon 21 Dec 2026',
  checklistLabel: 'Ticked by Mara Okafor, 21 Dec 2026',
  signedLabel: '5 of the 9 people with a voice profile signed for this',
  signedCount: 5,
  profileCount: 9,
};

export const adminSharedOff: AdminSharedView = {
  enabled: false,
  places: [
    'EU and EEA',
    'United Kingdom',
    'Switzerland',
    'Illinois',
    'Texas',
    'Washington',
    'Colorado',
  ],
  checklist: [
    "Our retention policy says profiles can also name people in colleagues' recordings",
    "We tell people in meetings that voices may be compared with colleagues' voice profiles",
    "We've done an impact assessment for this, or checked that we don't need one",
    "We've read the shared matching part of Voice profiles and the law",
  ],
  coversLabel:
    'Someone who signs can be named in recordings made by any of the 14 people here, and by anyone you approve later.',
  turnedOnLabel: null,
  checklistLabel: null,
  signedLabel: 'None of the 9 people with a voice profile signed for this yet',
  signedCount: 0,
  profileCount: 9,
};
