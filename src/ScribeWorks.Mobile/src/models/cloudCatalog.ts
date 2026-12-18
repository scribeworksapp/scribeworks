import { languages } from '../core/languages/languages';
import type { CatalogModel } from './modelCatalog';
import { modelCatalog } from './modelCatalog';

// The models a cloud transcribes, after the downloaded ones. They have no files, so the store counts them as ready;
// the settings screens only select one once the person has accepted the audio leaving the phone and saved a key.
// Whisper large v3 knows the same 99+ languages as the on-phone Whisper, so it takes every language of the table (Thai
// was not confirmed against OpenRouter's hosts; see docs/speech-models.md). Another model is one more entry here.
export const cloudCatalog: CatalogModel[] = [
  {
    info: {
      id: 'openrouter-whisper-large-v3',
      name: 'Whisper large v3 on OpenRouter',
      shortName: 'Whisper large v3',
      sizeLabel: 'Cloud',
      engine: 'openrouter',
      remoteModel: 'openai/whisper-large-v3',
      languages: languages.map((language) => language.code),
    },
    files: [],
  },
  // The speech model the server's admin picked in Settings › AI. Which model it is, and whether there is one, is the
  // server's to say, so the languages are the table's: the server's model is asked for the one language that is on, and
  // detects when there are several.
  {
    info: {
      id: 'server-transcription',
      name: "Your server's speech model",
      shortName: 'Your server',
      sizeLabel: 'Server',
      engine: 'server',
      languages: languages.map((language) => language.code),
    },
    files: [],
  },
];

// Everything the store lists: the downloaded models, then the cloud ones.
export const allModels: CatalogModel[] = [...modelCatalog, ...cloudCatalog];
