import { createContext } from 'react';

export type FindingsState = {
  // An admin hasn't put the notice away yet.
  tellAdmin: boolean;
  noticeSeen: () => void;
  // Reads GET /api/findings again, after the switch changed.
  refresh: () => Promise<void>;
};

export const FindingsContext = createContext<FindingsState>({
  tellAdmin: false,
  noticeSeen: () => {},
  refresh: async () => {},
});
