// The harness has no network: report offline, so start-up work that waits for Wi-Fi (the speaker models catch-up)
// does nothing and every screen renders from its seed alone.
const NetInfo = {
  fetch: async () => ({ type: 'none', isConnected: false, isInternetReachable: false }),
  addEventListener: () => () => undefined,
};

export default NetInfo;
