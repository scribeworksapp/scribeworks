import { useRouter } from 'expo-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { AdminSetupView, SignUpSettings } from '../../core/admin/AdminSetupApi';
import { whoCanJoinApplies } from '../../core/admin/readAdmin';
import { languageName } from '../../core/languages/languages';
import { onCodes } from '../../core/languages/list';
import type { PermissionState } from '../../core/permissions/types';
import { keepAudioOptions } from '../../screens/settings/sections/UploadStorageSection';
import { useSendsAudio } from '../../serverTranscription/useSendsAudio';
import { useServices } from '../../services/ServicesProvider';
import { fonts, LiveText, ProgressBar, radius, space, type, useTheme } from '../../theme';
import type { StepBodyProps } from '../stepTypes';
import { WizardFrame } from '../WizardFrame';

const signUpTitle: Record<SignUpSettings['mode'], string> = {
  approval: 'People you approve',
  invite_only: 'Only people you invite',
  unknown: 'Set on your server',
};

export const doneTestIds = {
  languages: 'done-languages',
  model: 'done-model',
  modelProgress: 'done-model-progress',
  permissions: 'done-permissions',
  upload: 'done-upload',
  aiProvider: 'done-ai-provider',
  whoCanJoin: 'done-who-can-join',
} as const;

// The last step (P6, and P12 for an admin): what was set, read from the stores, then an optional 30-second test.
export function DoneStep({ progress, next }: StepBodyProps) {
  const router = useRouter();
  const { session } = useServices();
  const isAdmin = useSyncExternalStore(session.subscribe, session.get)?.me.isAdmin ?? false;
  const lines = [
    <LanguagesLine key="languages" />,
    <ModelLine key="model" />,
    <PermissionsLine key="permissions" />,
    <UploadLine key="upload" />,
    ...(isAdmin ? [<AdminLines key="admin" />] : []),
  ];
  return (
    <WizardFrame
      testID="step-done"
      progress={progress}
      heading="You're set up"
      primary={{ label: 'Record a test', onPress: () => router.push('/record?test=1') }}
      secondary={{ label: 'Later', onPress: next }}
    >
      <Card>{lines}</Card>
      <Note>
        {isAdmin
          ? "More for admins, such as invites, storage and webhooks, is in the web app's Settings."
          : "Try it: record 30 seconds of yourself talking and watch it go from audio to a cleaned-up transcript. It's saved like any recording, and you can delete it."}
      </Note>
    </WizardFrame>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
      <View style={styles.lines}>{children}</View>
    </View>
  );
}

function Note({ children }: { children: string }) {
  const { colors } = useTheme();
  return <Text style={[type.body, { color: colors.inkMuted }]}>{children}</Text>;
}

function Line({
  title,
  value,
  testID,
  valueWidest,
  progress,
  progressTestID,
}: {
  title: string;
  value: string;
  testID: string;
  // The longest a live value can be: it keeps its width, so the title beside it never re-wraps while it counts or changes state.
  valueWidest?: string;
  progress?: number;
  progressTestID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View testID={testID} style={[styles.line, { borderBottomColor: colors.edge }]}>
      <View style={styles.lineText}>
        <Text style={[type.body, styles.title, { color: colors.ink }]}>{title}</Text>
        {valueWidest ? (
          <LiveText
            text={value}
            widest={valueWidest}
            testID={`${testID}-value`}
            style={[type.small, styles.value, { color: colors.inkMuted }]}
          />
        ) : (
          <Text
            style={[type.small, styles.value, { color: colors.inkMuted }]}
            testID={`${testID}-value`}
          >
            {value}
          </Text>
        )}
      </View>
      {progress === undefined ? null : (
        <View style={styles.lineBar}>
          <ProgressBar value={progress} testID={progressTestID} />
        </View>
      )}
    </View>
  );
}

// Re-renders whenever the store notifies.
function useStoreVersion(subscribe: (listener: () => void) => () => void) {
  const [, rerender] = useState(0);
  useEffect(() => subscribe(() => rerender((n) => n + 1)), [subscribe]);
}

// The languages that are on, in list order. None on means any language, as in Settings (D4).
function LanguagesLine() {
  const { models } = useServices();
  useStoreVersion(models.subscribe);
  const codes = onCodes(models.languages());
  const name = codes.length === 0 ? 'Any language' : codes.map(languageName).join(', ');
  return <Line testID={doneTestIds.languages} title={name} value="Languages" />;
}

function ModelLine() {
  const { models } = useServices();
  useStoreVersion(models.subscribe);
  const id = models.selectedId();
  const info = models.catalog().find((m) => m.id === id);
  const state = models.state(id);
  const value =
    state.status === 'ready'
      ? 'Ready'
      : state.status === 'downloading'
        ? `Downloading ${Math.round(state.progress * 100)}%`
        : state.status === 'failed'
          ? 'Download failed'
          : 'Not downloaded';
  return (
    <Line
      testID={doneTestIds.model}
      title={info?.name ?? id}
      value={value}
      valueWidest="Downloading 100%"
      progress={state.status === 'downloading' ? state.progress : undefined}
      progressTestID={doneTestIds.modelProgress}
    />
  );
}

function PermissionsLine() {
  const { permissions } = useServices();
  const [states, setStates] = useState<PermissionState[] | null>(null);
  useEffect(() => {
    let live = true;
    void Promise.all([permissions.state('microphone'), permissions.state('notifications')]).then(
      (read) => live && setStates(read),
    );
    return () => {
      live = false;
    };
  }, [permissions]);
  const value =
    states === null
      ? ''
      : states.every((s) => s === 'allowed')
        ? 'Allowed'
        : states.includes('denied')
          ? 'Not allowed'
          : 'Not asked yet';
  return <Line testID={doneTestIds.permissions} title="Microphone, notifications" value={value} />;
}

function UploadLine() {
  const { uploadSettings } = useServices();
  useStoreVersion(uploadSettings.subscribe);
  const { useMobileData, keepAudioDays } = uploadSettings.get();
  const sendsAudio = useSendsAudio();
  const title = !sendsAudio
    ? 'Audio stays on this phone'
    : useMobileData
      ? 'Audio uploaded on any network'
      : 'Audio uploaded on Wi-Fi';
  const keep = keepAudioOptions.find((o) => o.days === keepAudioDays)?.label ?? 'Custom';
  return (
    <Line
      testID={doneTestIds.upload}
      title={title}
      value={keepAudioDays === 0 ? 'Kept forever' : `Kept ${keep}`}
    />
  );
}

// The two server lines (P12). A call that fails leaves its line out.
function AdminLines() {
  const { adminSetup } = useServices();
  const [setup, setSetup] = useState<AdminSetupView | null>(null);
  const [signUp, setSignUp] = useState<SignUpSettings | null>(null);
  useEffect(() => {
    let live = true;
    adminSetup.setup().then(
      (view) => live && setSetup(view),
      () => undefined,
    );
    adminSetup.signUp().then(
      (view) => live && setSignUp(view),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [adminSetup]);
  return (
    <>
      {setup ? (
        <Line
          testID={doneTestIds.aiProvider}
          title={setup.aiProvider.providerName ?? 'Not set up'}
          value={setup.aiProvider.providerName ? 'AI on your server' : 'Set up on the web'}
        />
      ) : null}
      {signUp && (!setup || whoCanJoinApplies(setup.whoCanJoin)) ? (
        <Line
          testID={doneTestIds.whoCanJoin}
          title={signUpTitle[signUp.mode]}
          value={signUp.allowedDomains.length > 0 ? signUp.allowedDomains.join(', ') : 'No domains'}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, overflow: 'hidden' },
  line: {
    paddingHorizontal: space.l,
    paddingVertical: space.m,
    gap: space.s,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  lineBar: { position: 'absolute', left: space.l, right: space.l, bottom: space.xs },
  lines: { marginBottom: -StyleSheet.hairlineWidth },
  lineText: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  title: { flex: 1, fontFamily: fonts.bold },
  value: { flexShrink: 1, textAlign: 'right' },
});
