import { describe, expect, it } from 'vitest';
import { createPowerPolicy, type BatteryPort } from './powerPolicy';

function port(level: number, charging: boolean) {
  const handlers: { level?: (l: number) => void; charging?: (c: boolean) => void } = {};
  const battery: BatteryPort = {
    level: async () => level,
    charging: async () => charging,
    onLevel: (l) => ((handlers.level = l), () => {}),
    onCharging: (c) => ((handlers.charging = c), () => {}),
  };
  return { battery, handlers };
}

describe('powerPolicy', () => {
  it('reads the battery, then follows changes and tells subscribers', async () => {
    const { battery, handlers } = port(0.15, false);
    const power = createPowerPolicy(battery);
    let heard = 0;
    power.subscribe(() => heard++);
    await new Promise((r) => setTimeout(r, 0));
    expect([power.level, power.charging]).toEqual([0.15, false]);
    handlers.charging!(true);
    handlers.level!(0.16);
    expect([power.level, power.charging, heard]).toEqual([0.16, true, 3]);
  });

  it('treats an unreadable level as full', async () => {
    const power = createPowerPolicy(port(-1, false).battery);
    await new Promise((r) => setTimeout(r, 0));
    expect(power.level).toBe(1);
  });

  it('refresh reads a change that no event announced, and a failed read keeps the last one', async () => {
    const { battery } = port(0.15, false);
    const power = createPowerPolicy(battery);
    await new Promise((r) => setTimeout(r, 0));
    let heard = 0;
    power.subscribe(() => heard++);
    battery.level = async () => 0.99;
    battery.charging = async () => true;
    await power.refresh();
    await power.refresh();
    expect([power.level, power.charging, heard]).toEqual([0.99, true, 1]);
    battery.level = async () => Promise.reject(new Error('No battery service'));
    await power.refresh();
    expect([power.level, power.charging, heard]).toEqual([0.99, true, 1]);
  });
});
