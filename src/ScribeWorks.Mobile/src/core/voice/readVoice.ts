import { known } from '../compat/known';
import {
  chunkReasons,
  phoneProfileStates,
  voicePlaceKinds,
  voiceProfileStates,
  voiceTestStrengths,
  type ChunkResult,
  type PhoneVoiceProfile,
  type VoiceProfilePage,
  type VoiceTestResult,
} from './types';

// Each reply is parsed JSON, so each closed set goes through `known` before any screen sees it.
export function readVoiceProfilePage(reply: VoiceProfilePage): VoiceProfilePage {
  return {
    ...reply,
    state: known(voiceProfileStates, reply.state),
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
