import { describe, expect, it } from 'vitest';
import { languages } from '../core/languages/languages';
import { allModels, cloudCatalog } from './cloudCatalog';
import { engineModelId, engineModelName } from './engineModel';
import { modelCatalog } from './modelCatalog';

describe('cloud catalog', () => {
  it('lists Whisper large v3 on OpenRouter and the server, with no files to download', () => {
    expect(cloudCatalog.map((m) => m.info.id)).toEqual([
      'openrouter-whisper-large-v3',
      'server-transcription',
    ]);
    const { info, files } = cloudCatalog[0];
    expect(info.engine).toBe('openrouter');
    expect(info.remoteModel).toBe('openai/whisper-large-v3');
    expect(files).toEqual([]);
    expect(cloudCatalog[1].info.engine).toBe('server');
    expect(cloudCatalog[1].info.remoteModel).toBeUndefined();
    expect(cloudCatalog[1].files).toEqual([]);
  });

  it('knows every language of the table, like the on-phone Whisper', () => {
    for (const model of cloudCatalog) expect(model.info.languages).toHaveLength(languages.length);
  });

  it('comes after the downloaded models, which are unchanged', () => {
    expect(allModels.map((m) => m.info.id)).toEqual([
      ...modelCatalog.map((m) => m.info.id),
      'openrouter-whisper-large-v3',
      'server-transcription',
    ]);
    expect(allModels[0].info.id).toBe('whisper-small');
  });

  it('reads a recording made through OpenRouter back to its model name', () => {
    expect(engineModelId('openrouter:openrouter-whisper-large-v3')).toBe(
      'openrouter-whisper-large-v3',
    );
    expect(engineModelName('openrouter:openrouter-whisper-large-v3')).toBe(
      'Whisper large v3 on OpenRouter',
    );
    expect(engineModelName('sherpa-onnx:whisper-small')).toBe('Whisper small');
  });

  it('reads a recording made on the server back to its model name', () => {
    expect(engineModelId('server:server-transcription')).toBe('server-transcription');
    expect(engineModelName('server:server-transcription')).toBe("Your server's speech model");
  });
});
