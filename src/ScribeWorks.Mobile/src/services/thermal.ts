import type { ThermalPolicy } from '../core/transcribe/ThermalPolicy';
import { createNativeThermal } from '../transcribe/nativeThermal';

export function createThermal(): ThermalPolicy {
  return createNativeThermal();
}
