// GET /api/findings. start is null while nothing is counted; tellAdmin asks for the one-time notice.
export type FindingsView = { start: FindingsStart | null; tellAdmin: boolean };

export type FindingsStart = { app: string; person: string; collector: string };

// GET and PUT /api/admin/findings. offByEnvironment: the server's environment turns it off and the switch can't turn it on.
export type AdminFindingsView = {
  enabled: boolean;
  offByEnvironment: boolean;
  collectorHost: string;
};

export type SetFindingsEnabledRequest = { enabled: boolean };
