import { createMobileDataOnce as create, type MobileDataOnce } from '../core/upload/MobileDataOnce';

export function createMobileDataOnce(): MobileDataOnce {
  return create();
}
