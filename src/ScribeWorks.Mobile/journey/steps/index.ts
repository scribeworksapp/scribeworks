import type { Step } from '../Step';
import { meStep } from './me';
import { signInStep } from './signIn';

// The journey, in order. Every step runs even when an earlier one failed.
export const steps: readonly Step[] = [signInStep, meStep];
