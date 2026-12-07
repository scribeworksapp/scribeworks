import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import type { LockStartReadiness } from '../../core/recorder/LockStartSetup';
import { useServices } from '../../services/ServicesProvider';
import { useTheme } from '../../theme';
import { screenTestIds } from '../screenTestIds';

// The Buttons and shortcuts page: P16 on Android, P18 on iPhone. The platform comes from the readiness.
export function ButtonsScreen() {
  const { colors } = useTheme();
  const { lockStart } = useServices();
  const [, setReadiness] = useState<LockStartReadiness | null>(null);

  useFocusEffect(
    useCallback(() => {
      void lockStart.readiness().then(setReadiness);
    }, [lockStart]),
  );

  // TODO: the P16 and P18 guide replaces this empty root.
  return (
    <View testID={screenTestIds.buttons} style={{ flex: 1, backgroundColor: colors.ground }} />
  );
}
