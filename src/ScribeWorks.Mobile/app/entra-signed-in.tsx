import { Redirect } from 'expo-router';

// The Entra leg returns to scribeworks://entra-signed-in?code=… openAuthSessionAsync takes the code, but the router
// also opens the link as a route, so this one sends it home: SessionGate shows sign-in or the app from the session.
export default function EntraSignedIn() {
  return <Redirect href="/" />;
}
