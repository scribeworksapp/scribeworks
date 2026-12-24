import { useRouter } from 'expo-router';
import { useCallback, type FC, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useServices } from '../../services/ServicesProvider';
import { Button, Icon, radius, space, type, useTheme } from '../../theme';
import { useChunkRecorder } from './read/chunkRecorder';
import { PassageView } from './read/PassageView';
import { TestItPanel } from './read/TestItPanel';
import { useEnrolment } from './read/useEnrolment';
import { useTestIt, type UseTestIt } from './read/useTestIt';
import { useVoiceProfile } from './useVoiceProfile';
import type { ChunkRecorder } from './read/chunkRecorder';
import type { MicSource } from '../../core/recorder/MicSource';
import type { VoiceProfileApi } from '../../core/voice/VoiceProfileApi';

export interface ReadPassageScreenProps {
  // With one, reads the three passages and then makes the profile; without one, opens straight on Test it.
  consentId?: string;
}

export const ReadPassageScreen: FC<ReadPassageScreenProps> = ({ consentId }) => {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { voiceProfile, syncVoicePrint, mic } = useServices();
  const recorder = useChunkRecorder();
  const test = useTestIt(voiceProfile, recorder, mic);
  const goBack = useCallback(() => router.back(), [router]);
  return (
    <View
      testID="read-passage-screen"
      style={[styles.root, { backgroundColor: colors.ground, paddingTop: insets.top }]}
    >
      {consentId ? (
        <Enrolment
          consentId={consentId}
          api={voiceProfile}
          syncVoicePrint={syncVoicePrint}
          recorder={recorder}
          mic={mic}
          test={test}
          onBack={goBack}
        />
      ) : (
        <Frame>
          <TestItPanel test={test} onBack={goBack} />
        </Frame>
      )}
    </View>
  );
};

function Enrolment(props: {
  consentId: string;
  api: VoiceProfileApi;
  syncVoicePrint: () => Promise<void>;
  recorder: ChunkRecorder;
  mic: MicSource;
  test: UseTestIt;
  onBack(): void;
}) {
  const { colors } = useTheme();
  const { test, onBack } = props;
  const enrolment = useEnrolment(props);
  const loaded = useVoiceProfile();
  const { page } = enrolment;
  const close = async () => {
    await enrolment.close();
    await test.close();
    onBack();
  };
  return (
    <Frame>
      {page ? (
        <View testID="read-done" style={styles.done}>
          <View style={[styles.doneMark, { backgroundColor: colors.okSoft }]}>
            <Icon name="check" color={colors.ok} size={32} />
          </View>
          <Text
            accessibilityRole="header"
            style={[type.screen, styles.centered, { color: colors.ink }]}
          >
            Voice profile ready
          </Text>
          <Text style={[type.body, styles.centered, { color: colors.inkMuted }]}>
            From now on you&apos;re labelled You in your recordings on {page.serverName} and on this
            phone.
          </Text>
          <TestItPanel test={test} onBack={onBack} />
          <View style={styles.finish}>
            <Button
              testID="read-finish"
              variant="primary"
              label="Done"
              onPress={() => void close()}
            />
          </View>
        </View>
      ) : loaded.page ? (
        <PassageView enrolment={enrolment} passages={loaded.page.passages} onBack={onBack} />
      ) : (
        <Text
          testID="read-loading"
          style={[type.body, styles.centered, { color: colors.inkMuted }]}
        >
          {loaded.error ?? 'Loading…'}
        </Text>
      )}
    </Frame>
  );
}

// The scrolling page under the nav bar, whose back control is the only way out. Leaving unmounts the
// recorder hook, which discards a clip in progress.
function Frame({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xl }]}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: space.edge, gap: space.m },
  done: { flex: 1, gap: space.m },
  doneMark: {
    width: 64,
    height: 64,
    borderRadius: radius.pill,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
  },
  centered: { textAlign: 'center' },
  finish: { marginTop: 'auto' },
});
