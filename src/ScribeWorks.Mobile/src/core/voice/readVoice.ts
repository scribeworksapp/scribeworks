import { known } from '../compat/known';
import {
  chunkReasons,
  phoneProfileStates,
  sharedVoiceStates,
  voicePlaceKinds,
  voiceProfileStates,
  voiceTestStrengths,
  type ChunkResult,
  type PhoneVoiceProfile,
  type VoiceProfilePage,
  type VoiceTestResult,
} from './types';

// Each reply is parsed JSON, so each closed set goes through `known` before any screen sees it. A server older than
// shared matching sends no `shared`, and the page then has none.
export function readVoiceProfilePage(reply: VoiceProfilePage): VoiceProfilePage {
  return {
    ...reply,
    state: known(voiceProfileStates, reply.state),
    shared: reply.shared
      ? {
          ...reply.shared,
          state: known(sharedVoiceStates, reply.shared.state),
          noticeLabel: reply.shared.noticeLabel ?? null,
          named: reply.shared.named ?? null,
        }
      : null,
    places: reply.places.map((place) => ({
      ...place,
      kind: known(voicePlaceKinds, place.kind),
    })),
  };
}

export function readChunkResult(reply: ChunkResult): ChunkResult {
  return {
    ...reply,
    reason: reply.reason === null ? null : known(chunkReasons, reply.reason),
  };
}

export function readVoiceTestResult(reply: VoiceTestResult): VoiceTestResult {
  return { ...reply, strength: known(voiceTestStrengths, reply.strength) };
}

export function readPhoneVoiceProfile(reply: PhoneVoiceProfile): PhoneVoiceProfile {
  return { ...reply, state: known(phoneProfileStates, reply.state) };
}
