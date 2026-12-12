import { View } from 'react-native';
import { screenTestIds } from '../screenTestIds';

// TODO: the wizard flow replaces this empty root.
export function SetupScreen() {
  return <View testID={screenTestIds.setup} style={{ flex: 1 }} />;
}
