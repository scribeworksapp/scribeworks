// H3 GET /api/webhooks/summary.
export interface WebhooksSummary {
  mineOn: number;
  mineFailing: number;
  serverCount: number;
  settingsUrl: string;
}

export interface WebhooksApi {
  summary(): Promise<WebhooksSummary>;
  // PUT /api/recordings/{id}/webhooks. Resolves when the server answers 200 and ignores the body.
  setSendToWebhooks(serverId: string, send: boolean): Promise<void>;
}
