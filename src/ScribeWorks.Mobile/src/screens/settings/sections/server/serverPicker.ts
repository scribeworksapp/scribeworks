import { languageName } from '../../../../core/languages/languages';
import type {
  SpeechModelOption,
  TranscriptionOptions,
} from '../../../../core/transcription/TranscriptionApi';
import { ApiFailure } from '../../../../core/upload/RecordingsApi';
import type { PillTone } from '../models/ModelPill';

export const sheetTitle = 'Speech model on your server';
export const serverGroupTitle = 'On your server';
export const cloudGroupTitle = 'Cloud · audio leaves your server';
export const sheetNote = 'A change applies to recordings made from now on.';
export const askAgainNote = "We'll ask again if you pick a different cloud provider.";
export const useServerModel = 'Use a server model';

export interface PickerBadge {
  text: string;
  tone: PillTone;
}

export interface PickerRow {
  model: SpeechModelOption;
  badges: PickerBadge[];
  // What the server says about the model, then the languages that are on and it doesn't know.
  detail: string;
  // A model that misses a language the person records in can't be picked while another in its group knows them all.
  disabled: boolean;
}

export interface PickerGroups {
  server: PickerRow[];
  cloud: PickerRow[];
}

// "English", "English and Thai", "English, Thai and German".
export function joinNames(codes: readonly string[]): string {
  const names = codes.map(languageName);
  return names.length <= 1
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

export function subtitle(on: readonly string[]): string | null {
  return on.length === 0 ? null : `For ${joinNames(on)}, the languages you record in.`;
}

// The two groups of the sheet, in the server's order. A model with no list of languages (a cloud model whose languages
// aren't known) is never greyed and never said to miss one. When no model of a group knows every language, none of that
// group is greyed: the person still chooses between them, and nobody is left with only a cloud model to pick.
// "Best fit" goes to the first server model that knows every language that is on.
export function pickerGroups(options: TranscriptionOptions, on: readonly string[]): PickerGroups {
  const missingOf = (model: SpeechModelOption) =>
    model.languages.length === 0 ? [] : on.filter((code) => !model.languages.includes(code));
  const rowOf = (model: SpeechModelOption, _: number, group: SpeechModelOption[]): PickerRow => {
    const missing = missingOf(model);
    const badges: PickerBadge[] = [];
    if (model.where === 'cloud') badges.push({ text: 'Cloud', tone: 'wait' });
    if (model.isDefault) badges.push({ text: 'Default', tone: 'info' });
    return {
      model,
      badges,
      detail:
        missing.length > 0
          ? `${model.detailLabel} · doesn't know ${joinNames(missing)}`
          : model.detailLabel,
      disabled: missing.length > 0 && group.some((m) => missingOf(m).length === 0),
    };
  };
  const server = options.models.filter((m) => m.where === 'server').map(rowOf);
  const cloud = options.models.filter((m) => m.where === 'cloud').map(rowOf);
  const best = server.find(
    ({ model }) => on.length > 0 && model.languages.length > 0 && missingOf(model).length === 0,
  );
  best?.badges.unshift({ text: 'Best fit', tone: 'ok' });
  return { server, cloud };
}

// The id a consent request carries. A ref names it without dashes; the request is a standard Guid.
export function providerIdOf(ref: string): string {
  const [kind, id] = ref.split('/');
  if (kind !== 'cloud' || !id) throw new Error(`Not a cloud model: ${ref}`);
  return /^[0-9a-f]{32}$/i.test(id)
    ? `${id.slice(0, 8)}-${id.slice(8, 12)}-${id.slice(12, 16)}-${id.slice(16, 20)}-${id.slice(20)}`
    : id;
}

// Who gets the audio, in words: a provider with no name is known by its host.
export function providerLabel(model: SpeechModelOption): string {
  return model.providerName ?? model.providerHost ?? 'this cloud provider';
}

// "OpenAI · gpt-transcribe": the provider, then the model without the provider's name repeated.
export function consentCard(model: SpeechModelOption): string {
  const provider = providerLabel(model);
  const own = model.name.startsWith(`${provider} `)
    ? model.name.slice(provider.length + 1)
    : model.name;
  return `${provider} · ${own}`;
}

export function consentTitle(model: SpeechModelOption): string {
  return `Send meeting audio to ${providerLabel(model)}?`;
}

export function consentBody(model: SpeechModelOption): string {
  const host = model.providerHost && model.providerName ? ` (${model.providerHost})` : '';
  const onward = model.passesOn ? ', which passes it to the company that runs the model,' : '';
  return `Your meeting audio will be sent to ${providerLabel(model)}${host}${onward} to be transcribed. It leaves your ScribeWorks server. Your admin allows this.`;
}

export const consentSend = (model: SpeechModelOption) => `Send to ${providerLabel(model)}`;

export const policyLabel = (model: SpeechModelOption) => `${providerLabel(model)}'s data policy`;

// What went wrong when the OK couldn't be saved. Either way nothing was sent and the model is the one it was.
export function consentFailure(error: unknown): string {
  const kept = "Nothing was sent, and your model hasn't changed.";
  if (error instanceof ApiFailure && error.kind === 'offline') {
    return `Couldn't reach your server to save your OK. ${kept} Check your connection and try again.`;
  }
  if (error instanceof ApiFailure && error.kind === 'client') {
    return `Your server didn't accept that. Cloud models may have been turned off. ${kept}`;
  }
  return `Couldn't save your OK. ${kept} Try again.`;
}
