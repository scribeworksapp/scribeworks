import { HubConnectionBuilder, LogLevel, type IHttpConnectionOptions } from '@microsoft/signalr';
import { openLiveConnection } from './hubConnection';
import { LIVE_HUB_PATH, type LiveConnection, type LiveConnectionOptions } from './liveConnection';

// A connection to LiveHub over any transport SignalR offers (WebSockets, then SSE, then long polling). On the web the
// browser sends the cookie; on the phone SignalR sends the secret as Authorization on negotiate and as the access_token
// query where a header can't go.
export function createLiveConnection(options: LiveConnectionOptions): LiveConnection {
  const { accessToken } = options;
  // SignalR adds no Authorization header for an empty token.
  const http: IHttpConnectionOptions = accessToken
    ? { accessTokenFactory: () => accessToken() ?? '' }
    : {};
  return openLiveConnection((retryPolicy) =>
    new HubConnectionBuilder()
      .withUrl(options.baseUrl + (options.hubPath ?? LIVE_HUB_PATH), http)
      .withAutomaticReconnect(retryPolicy)
      .configureLogging(LogLevel.None)
      .build(),
  );
}
