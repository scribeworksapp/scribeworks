import type { DownloadInfo } from '../core/transcribe/ModelStore';
import type { CatalogEntry } from './modelCatalog';

// The same two files the server pins in src/tools/speaker-models.sha256 (D4), commit-pinned on Hugging Face.
const segmentationBase =
  'https://huggingface.co/csukuangfj/sherpa-onnx-pyannote-segmentation-3-0/resolve/9403a6902bb58e3d5ae8c7e77c3422de279db2e0';
const embeddingBase =
  'https://huggingface.co/csukuangfj/speaker-embedding-models/resolve/a8055d6daef723a6a4ecf4de233708575bf4994f';

export const speakerModelId = 'speakers-pyannote3-campp';

export const speakerModelCatalog: CatalogEntry<DownloadInfo>[] = [
  {
    info: {
      id: speakerModelId,
      name: 'Speaker models',
      sizeLabel: `${Math.round((5992913 + 28281165) / 1e6)} MB`,
    },
    files: [
      {
        role: 'segmentation',
        name: 'segmentation.onnx',
        url: `${segmentationBase}/model.onnx`,
        bytes: 5992913,
        sha256: '220ad67ca923bef2fa91f2390c786097bf305bceb5e261d4af67b38e938e1079',
      },
      {
        role: 'embedding',
        name: 'embedding.onnx',
        url: `${embeddingBase}/3dspeaker_speech_campplus_sv_zh_en_16k-common_advanced.onnx`,
        bytes: 28281165,
        sha256: '53cab20ba8f2eb2f6e2d89ecc18e88ef3222169b61b4419cbc13666744a4574b',
      },
    ],
  },
];
