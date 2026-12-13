import { harness } from '../harnessState';

// The mock-up's P9 names WhatsApp as the sharing app; a picture scene sets harness.sharedFrom to name another.
export async function getShareReferrer() {
  return harness.sharedFrom;
}
