// Under Node, SignalR asks for the "ws" package, which a file with nothing to install doesn't have. These two lines make it
// take the React Native path, which is the one the phone takes.
Object.defineProperty(process, 'release', { value: { name: 'react-native' } });
globalThis.window = globalThis as unknown as Window & typeof globalThis;

// SignalR's React Native path opens its socket as React Native's WebSocket takes them: (url, protocols, { headers }).
// That is where the secret goes, as an Authorization header. Node's own WebSocket takes (url, { protocols, headers }) and
// ignores a third argument, so the header never left and the protocols were the string "null". This class is the phone's
// signature on top of Node's socket.
const NodeWebSocket = globalThis.WebSocket;
class ReactNativeWebSocket extends NodeWebSocket {
  constructor(
    url: string | URL,
    protocols?: string | string[] | null,
    options?: { headers?: Record<string, string> },
  ) {
    super(url, { protocols: protocols ?? undefined, headers: options?.headers } as never);
  }
}
globalThis.WebSocket = ReactNativeWebSocket as typeof WebSocket;
