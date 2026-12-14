// pnpm run journey:dev -- <server> <email> <password>
// Signs in at /api/auth/password, asks for a sign-in code the way the website does, and runs the built journey file.
// Build it first with pnpm run journey:build.
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [serverArg, email, password] = process.argv.slice(2).filter((arg) => arg !== '--');
if (!serverArg || !email || !password) {
  console.error('Usage: pnpm run journey:dev -- <server> <email> <password>');
  process.exit(2);
}
const server = serverArg.replace(/\/+$/, '');
const json = { 'content-type': 'application/json' };

const signIn = await fetch(`${server}/api/auth/password`, {
  method: 'POST',
  headers: json,
  body: JSON.stringify({ email, password, returnTo: '/' }),
});
if (!signIn.ok) {
  console.error(`Password sign-in answered ${signIn.status}`);
  process.exit(2);
}
const cookie = signIn.headers
  .getSetCookie()
  .map((c) => c.split(';')[0])
  .join('; ');

const verifier = randomBytes(32).toString('base64url');
const challenge = createHash('sha256').update(verifier).digest('base64url');
const codes = await fetch(`${server}/api/auth/device-sessions/codes`, {
  method: 'POST',
  headers: { ...json, cookie, origin: server },
  body: JSON.stringify({
    challenge,
    state: randomBytes(12).toString('base64url'),
    deviceName: 'Journey',
  }),
});
if (!codes.ok) {
  console.error(`Asking for a sign-in code answered ${codes.status}`);
  process.exit(2);
}
const code = new URL((await codes.json()).openAppUrl).searchParams.get('code');

const file = resolve(dirname(fileURLToPath(import.meta.url)), '../dist-journey/app-journey.mjs');
const child = spawn(process.execPath, [file], {
  stdio: 'inherit',
  env: {
    ...process.env,
    SCRIBEWORKS_JOURNEY_SERVER: server,
    SCRIBEWORKS_JOURNEY_CODE: code,
    SCRIBEWORKS_JOURNEY_VERIFIER: verifier,
  },
});
child.on('exit', (status) => process.exit(status ?? 2));
