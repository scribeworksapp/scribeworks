const DEFAULT_TENANT = '75f66454-79b5-4efd-8233-0349b412607c';
const DEFAULT_CLIENT = '00000000-0000-4000-8000-000000000001';

// C-E8: App Proxy pre-auth without a real tenant — blocks unless Authorization is the expected Entra bearer.
export function fakeAppProxy(options: {
  token: string;
  inner: typeof fetch;
  tenant?: string;
  clientId?: string;
}): typeof fetch {
  const tenant = options.tenant ?? DEFAULT_TENANT;
  const clientId = options.clientId ?? DEFAULT_CLIENT;
  return async (input, init) => {
    const headers = new Headers(init?.headers);
    const authorization = headers.get('Authorization');
    if (authorization === `Bearer ${options.token}`) {
      return options.inner(input, init);
    }
    const url = `https://login.microsoftonline.com/${tenant}/oauth2/authorize?client_id=${clientId}&state=AppProxyState%3Adeadbeef`;
    const response = new Response('<html>Sign in</html>', {
      status: 200,
      headers: { 'Content-Type': 'text/html' },
    });
    Object.defineProperty(response, 'url', { value: url });
    return response;
  };
}
