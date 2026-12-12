import type { NearbyDevice } from '../../core/devices/NearbyDevicesStore';
import type { DeviceSource } from '../../core/sources/DeviceSource';

export interface RecorderCard {
  id: string;
  name: string;
  // Set while the recorder is in range.
  device: NearbyDevice | null;
  // What the second line says when it is not in range.
  notNearbyLine: string;
}

export const notNearbyLine = (backgroundCopy: boolean) =>
  backgroundCopy ? "Not nearby · copies when it's in range" : 'Not nearby';

// One card per paired recorder, in the order they were paired, so a recorder coming into range never moves a card. A
// recorder in range that is not paired follows them.
export function recorderCards(
  paired: Pick<DeviceSource, 'id' | 'name' | 'settings'>[],
  nearby: NearbyDevice[],
): RecorderCard[] {
  const pairedIds = new Set(paired.map((source) => source.id));
  return [
    ...paired.map((source) => ({
      id: source.id,
      name: source.name,
      device: nearby.find((d) => d.id === source.id) ?? null,
      notNearbyLine: notNearbyLine(source.settings().backgroundCopy),
    })),
    ...nearby
      .filter((d) => !pairedIds.has(d.id))
      .map((device) => ({
        id: device.id,
        name: device.name,
        device,
        notNearbyLine: notNearbyLine(true),
      })),
  ];
}
