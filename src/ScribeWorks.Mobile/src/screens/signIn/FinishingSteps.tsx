import { Text, View } from 'react-native';

export type StepState = 'waiting' | 'running' | 'done' | 'failed';

// The steps after the browser hands back: server, signed in, phone key, ready. `phoneKey`, not `key`, which React reserves.
// TODO: draw the steps (P11).
export function FinishingSteps(
  props: Record<'server' | 'signedIn' | 'phoneKey' | 'ready', StepState>,
) {
  return (
    <View>
      <Text>{`${props.server} ${props.signedIn} ${props.phoneKey} ${props.ready}`}</Text>
    </View>
  );
}
