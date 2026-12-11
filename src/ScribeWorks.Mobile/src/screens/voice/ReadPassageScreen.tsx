/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { useRouter } from 'expo-router';
import { useCallback, type FC, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useServices } from '../../services/ServicesProvider';
import { fonts, Icon, useTheme } from '../../theme';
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
        <Frame onClose={() => void test.close().then(goBack)}>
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
    <Frame onClose={() => void close()}>
      {page ? (
        <View testID="read-done" style={styles.done}>
          <Text style={[styles.title, { color: colors.ink }]}>Voice profile ready</Text>
          <Text style={[styles.lead, { color: colors.inkMuted }]}>
            From now on you&apos;re labelled You in your recordings on {page.serverName} and on this
            phone.
          </Text>
          <TestItPanel test={test} onBack={onBack} />
          <Pressable
            testID="read-finish"
            accessibilityRole="button"
            onPress={() => void close()}
            style={[styles.finish, { backgroundColor: colors.signal }]}
          >
            <Text style={[styles.finishText, { color: colors.signalInk }]}>Done</Text>
          </Pressable>
        </View>
      ) : loaded.page ? (
        <PassageView enrolment={enrolment} passages={loaded.page.passages} onBack={onBack} />
      ) : (
        <Text testID="read-loading" style={[styles.lead, { color: colors.inkMuted }]}>
          {loaded.error ?? 'Loading…'}
        </Text>
      )}
    </Frame>
  );
}

// The close button above the content.
function Frame({ onClose, children }: { onClose(): void; children: ReactNode }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
      keyboardShouldPersistTaps="handled"
    >
      <Pressable
        testID="read-close"
        accessibilityRole="button"
        accessibilityLabel="Close"
        onPress={onClose}
        style={styles.close}
      >
        <Icon name="close" color={colors.ink} size={24} />
      </Pressable>
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: 20, gap: 14 },
  close: { alignSelf: 'flex-end', padding: 8 },
  done: { flex: 1, gap: 14 },
  title: { fontSize: 21, fontFamily: fonts.bold, textAlign: 'center' },
  lead: { fontSize: 15, fontFamily: fonts.regular, lineHeight: 22, textAlign: 'center' },
  finish: { marginTop: 'auto', borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  finishText: { fontSize: 16, fontFamily: fonts.regular },
});
