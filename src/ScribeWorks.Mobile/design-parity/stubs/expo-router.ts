import { harness } from '../harnessState';

const noop = () => undefined;
const router = { push: noop, replace: noop, back: noop, navigate: noop };

export const useRouter = () => router;
export const useLocalSearchParams = () => harness.params;
export const useIsFocused = () => true;
