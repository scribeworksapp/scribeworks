import * as SecureStore from 'expo-secure-store';
import { createPlaudKeyStore } from './plaudKeyStore';

export const secureStorePlaudKeyStore = createPlaudKeyStore(SecureStore);
