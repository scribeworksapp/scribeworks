import { PlaudCancelledError, PlaudTimeoutError } from './errors';

type Item = Uint8Array | Error;
interface Waiter {
  resolve: (packet: Uint8Array) => void;
  reject: (error: Error) => void;
}

// Ordered packets from the device. Flows are sequential, so there is one waiter at a time.
// An Error pushed in is thrown to whoever reads next.
export class PacketInbox {
  private items: Item[] = [];
  private waiter: Waiter | null = null;

  push(item: Item): void {
    if (this.waiter) {
      const w = this.waiter;
      this.waiter = null;
      if (item instanceof Error) w.reject(item);
      else w.resolve(item);
    } else {
      this.items.push(item);
    }
  }

  clear(): void {
    this.items = [];
  }

  next(timeoutMs: number, signal?: AbortSignal): Promise<Uint8Array> {
    const queued = this.items.shift();
    if (queued) return queued instanceof Error ? Promise.reject(queued) : Promise.resolve(queued);
    if (signal?.aborted) return Promise.reject(new PlaudCancelledError());
    if (this.waiter) return Promise.reject(new Error('Another read is already waiting'));
    return new Promise<Uint8Array>((resolve, reject) => {
      const finish = () => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        this.waiter = null;
      };
      const timer = setTimeout(() => {
        finish();
        reject(new PlaudTimeoutError('Timed out waiting for the device'));
      }, timeoutMs);
      const onAbort = () => {
        finish();
        reject(new PlaudCancelledError());
      };
      signal?.addEventListener('abort', onAbort);
      this.waiter = {
        resolve: (p) => {
          finish();
          resolve(p);
        },
        reject: (e) => {
          finish();
          reject(e);
        },
      };
    });
  }
}
