// Where the phone keeps the person's OpenRouter key. It never goes to the ScribeWorks server.
export interface CloudKeyStore {
  load(): Promise<string | null>;
  save(key: string): Promise<void>;
  clear(): Promise<void>;
}
