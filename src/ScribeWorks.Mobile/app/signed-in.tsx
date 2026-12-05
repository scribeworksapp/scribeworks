import { Redirect } from 'expo-router';

// The sign-in handoff returns to scribeworks://signed-in?code=… (C4). openAuthSessionAsync takes the code, but the router
// also opens the link as a route, so this one sends it home: SessionGate shows sign-in or the app from the session.
export default function SignedIn() {
  return <Redirect href="/" />;
}
