import * as Battery from 'expo-battery';
import type { PowerPolicy } from '../core/transcribe/PowerPolicy';
import { createPowerPolicy } from './powerPolicy';

const isCharging = (state: Battery.BatteryState) =>
  state === Battery.BatteryState.CHARGING || state === Battery.BatteryState.FULL;

export function createExpoPowerPolicy(): PowerPolicy {
  return createPowerPolicy({
    level: () => Battery.getBatteryLevelAsync(),
    charging: async () => isCharging(await Battery.getBatteryStateAsync()),
    onLevel: (listener) => {
      const subscription = Battery.addBatteryLevelListener((e) => listener(e.batteryLevel));
      return () => subscription.remove();
    },
    onCharging: (listener) => {
      const subscription = Battery.addBatteryStateListener((e) =>
        listener(isCharging(e.batteryState)),
      );
      return () => subscription.remove();
    },
  });
}
