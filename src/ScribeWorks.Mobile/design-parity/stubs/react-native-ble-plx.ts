// The harness has no Bluetooth: a BleManager that reports Bluetooth on and never finds a device, so screens that reach
// the Plaud store render their idle state. The screens' content comes from the design-parity scenarios, not from here.
type Subscription = { remove(): void };
const none: Subscription = { remove: () => {} };

export class BleManager {
  state(): Promise<string> {
    return Promise.resolve('PoweredOn');
  }
  onStateChange(listener: (state: string) => void, emitCurrent = false): Subscription {
    if (emitCurrent) listener('PoweredOn');
    return none;
  }
  startDeviceScan(): Promise<void> {
    return Promise.resolve();
  }
  stopDeviceScan(): Promise<void> {
    return Promise.resolve();
  }
  cancelDeviceConnection(): Promise<void> {
    return Promise.resolve();
  }
  destroy(): Promise<void> {
    return Promise.resolve();
  }
}

export type BleRestoredState = { connectedPeripherals: unknown[] };
export const State = { PoweredOn: 'PoweredOn', Unauthorized: 'Unauthorized' } as const;
