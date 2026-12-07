// The patched binding's diarization module, loaded on first use so a phone where it fails to load only loses speakers.
type Binding = typeof import('react-native-sherpa-onnx/diarization');

let loading: Promise<Binding | null> | null = null;

export function loadDiarizationBinding(): Promise<Binding | null> {
  // A require, not a static import: the binding looks its native module up when it loads, and that throws where the
  // module is missing.
  loading ??= new Promise((resolve) => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      resolve(require('react-native-sherpa-onnx/diarization') as Binding);
    } catch {
      resolve(null);
    }
  });
  return loading;
}

export async function requireDiarizationBinding(): Promise<Binding> {
  const binding = await loadDiarizationBinding();
  if (!binding) throw new Error('Finding speakers is not available on this phone.');
  return binding;
}

export function abortError(): Error {
  const error = new Error('Finding speakers was stopped.');
  error.name = 'AbortError';
  return error;
}
