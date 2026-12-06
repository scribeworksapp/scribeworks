import { View } from 'react-native';
import { useTheme } from '../../theme';
import { screenTestIds } from '../screenTestIds';

// The lock-screen start setup page: P11 on Android, P13 on iPhone.
// TODO: draw the switch, the risk line and the readiness checklist; until then it is an empty page.
export function LockStartScreen() {
  const { colors } = useTheme();
  return (
    <View testID={screenTestIds.lockStart} style={{ flex: 1, backgroundColor: colors.ground }} />
  );
}
