// Under Node, SignalR asks for the "ws" package, which a file with nothing to install doesn't have. These two lines make it
// take the React Native path, which is the one the phone takes.
Object.defineProperty(process, 'release', { value: { name: 'react-native' } });
globalThis.window = globalThis as unknown as Window & typeof globalThis;
