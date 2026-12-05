import Constants from 'expo-constants';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { versionLabel } from './appVersion';
import { homeTestIds } from './testIds';

// The blank app's only screen: the name and the version.
export function HomeScreen() {
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.body}>
        <Text style={styles.title} testID={homeTestIds.title}>
          ScribeWorks
        </Text>
        <Text style={styles.version} testID={homeTestIds.version}>
          {versionLabel(Constants.expoConfig?.version)}
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  title: { fontSize: 32, fontWeight: '700' },
  version: { fontSize: 14, opacity: 0.6 },
});
