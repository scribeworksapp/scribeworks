import type { LiveConnection } from '@scribeworks/core';
import { createContext } from 'react';

// The page's live connection, or null when there is none (signed out): the hooks then do nothing.
export const LiveContext = createContext<LiveConnection | null>(null);
