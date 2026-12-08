import { createNativeEmbedder } from './nativeEmbedder';

type Binding = Record<string, jest.Mock>;
const binding = jest.requireMock('react-native-sherpa-onnx/diarization') as Binding;
const models = { id: 'speakers', files: { segmentation: '/m/seg.onnx', embedding: '/m/emb.onnx' } };

beforeEach(() => {
  jest.clearAllMocks();
});

describe('native embedder', () => {
  it('is available when the binding loads', async () => {
    expect(await createNativeEmbedder(models).available()).toBe(true);
  });

  it('makes one extractor per instance, lazily, and normalises the output', async () => {
    binding.computeEmbedding.mockResolvedValue([3, 4]);
    const embedder = createNativeEmbedder(models);
    expect(binding.createExtractor).not.toHaveBeenCalled();
    const samples = new Float32Array(16_000);
    const [a, b] = await Promise.all([embedder.embed(samples), embedder.embed(samples)]);
    await embedder.embed(samples);
    expect(binding.createExtractor).toHaveBeenCalledTimes(1);
    expect(binding.createExtractor).toHaveBeenCalledWith('/m/emb.onnx', 2);
    expect(binding.computeEmbedding).toHaveBeenCalledWith('extractor-1', samples, 16_000);
    expect(Array.from(a as Float32Array)).toEqual([0.6000000238418579, 0.800000011920929]);
    expect(b).toEqual(a);
    createNativeEmbedder(models);
    await createNativeEmbedder(models).embed(samples);
    expect(binding.createExtractor).toHaveBeenCalledTimes(2);
  });

  it('retries the extractor after a failed creation', async () => {
    binding.computeEmbedding.mockResolvedValue([1, 0]);
    binding.createExtractor.mockRejectedValueOnce(new Error('bad model'));
    const embedder = createNativeEmbedder(models);
    await expect(embedder.embed(new Float32Array(10))).rejects.toThrow('bad model');
    await expect(embedder.embed(new Float32Array(10))).resolves.toBeInstanceOf(Float32Array);
  });
});
