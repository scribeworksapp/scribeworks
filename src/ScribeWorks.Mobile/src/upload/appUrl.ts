const APP_PREFIX = '/api/app';

// C6: every call the phone makes goes under /api/app/, which an identity proxy lets through. Callers keep passing the
// /api/... paths the server makes and documents (and /hubs/... for the live hub); this is the only place that joins a
// server address to one. A path already under /api/app/ is left alone, so nothing is doubled.
export function appPath(path: string): string {
  if (path === APP_PREFIX || path.startsWith(`${APP_PREFIX}/`) || path.startsWith(`${APP_PREFIX}?`))
    return path;
  if (path.startsWith('/api/') || path === '/api')
    return `${APP_PREFIX}${path.slice('/api'.length)}`;
  if (path.startsWith('/hubs/')) return `${APP_PREFIX}${path}`;
  return path;
}

export function appUrl(base: string, path: string): string {
  return `${base.replace(/\/+$/, '')}${appPath(path)}`;
}
