import { speakerModelCatalog } from '../../models/speakerModelCatalog';

// The embedding model every print is made with. A print made with another file is useless here.
const embedding = speakerModelCatalog
  .flatMap((model) => model.files)
  .find((file) => file.role === 'embedding');
if (!embedding) throw new Error('The speaker model catalog has no embedding file');

export const EMBEDDING_MODEL_SHA: string = embedding.sha256;
