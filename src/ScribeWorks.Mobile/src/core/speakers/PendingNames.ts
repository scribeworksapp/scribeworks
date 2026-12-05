export interface PendingName {
  serverId: string;
  speakerId: string;
  name: string;
}

// Names typed while the server could not be reached, kept until they are sent. One name waits per speaker.
export interface PendingNames {
  // A second name for the same speaker replaces the first.
  add(item: PendingName): Promise<void>;
  list(): Promise<PendingName[]>;
  remove(item: Pick<PendingName, 'serverId' | 'speakerId'>): Promise<void>;
  subscribe(listener: () => void): () => void;
}
