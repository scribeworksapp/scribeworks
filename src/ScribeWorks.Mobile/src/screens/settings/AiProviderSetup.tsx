import * as Clipboard from 'expo-clipboard';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { AdminSetupError, type QuickSetupResult } from '../../core/admin/AdminSetupApi';
import { useServices } from '../../services/ServicesProvider';
import type { StepContext } from '../../settings/types';
import {
  Button,
  chromeText,
  fonts,
  radius,
  size,
  space,
  Tappable,
  Toggle,
  type,
  useTheme,
  useToast,
} from '../../theme';
import { WherePill } from './ai/WherePill';

type Choice = 'openrouter' | 'local' | 'later';

const options: { id: Choice; title: string; detail: string; where?: 'cloud' | 'local' }[] = [
  {
    id: 'openrouter',
    title: 'OpenRouter',
    detail: 'Many models, pay per use. Text is sent to OpenRouter.',
    where: 'cloud',
  },
  {
    id: 'local',
    title: 'A model server you run',
    detail: 'Such as Ollama. Text stays on your network.',
    where: 'local',
  },
  {
    id: 'later',
    title: 'Set up later on the web',
    detail: 'Recordings are transcribed but not cleaned up',
  },
];

// What each refusal says, under the field it names.
const refusals: Record<string, string> = {
  key_refused: "OpenRouter didn't accept that key. Check it and try again.",
  unreachable: "Couldn't reach that address. Check it, and that the server is running.",
  no_models: 'That server has no models yet. Add one, then check again.',
};

// P10: choose where clean-up and summaries run and, for the first provider, add its key or address. In a step the
// frame's button is "Check key"; in Settings it is a button under the form.
export function AiProviderSetup({
  step,
  onSetUp,
  onAlreadySetUp,
}: {
  step?: StepContext;
  // Called once the server has the provider and picked its models.
  onSetUp?: (result: QuickSetupResult) => void;
  // Called when the server answers that it already has a provider (another admin or the web got there first).
  onAlreadySetUp?: () => void;
}) {
  const { colors } = useTheme();
  const { adminSetup } = useServices();
  const toast = useToast();
  // Read through a ref so a parent's new callback each render never changes `check`, which the frame's button follows.
  const latest = useRef({ onSetUp, onAlreadySetUp, toast });
  latest.current = { onSetUp, onAlreadySetUp, toast };
  const [choice, setChoice] = useState<Choice>('openrouter');
  const [apiKey, setApiKey] = useState('');
  const [address, setAddress] = useState('');
  const [deny, setDeny] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<QuickSetupResult | null>(null);
  const [already, setAlready] = useState(false);
  // The server takes only the first provider, so a saved check (or an existing provider) is final.
  const done = result !== null || already;
  const frozen = done || busy;

  const local = choice === 'local';
  const check = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const saved = await adminSetup.quickAiSetup({
        kind: local ? 'local' : 'openrouter',
        apiKey: local ? null : apiKey.trim(),
        baseUrl: local ? address.trim() : null,
        denyDataCollection: deny,
      });
      setResult(saved);
      latest.current.onSetUp?.(saved);
    } catch (e) {
      if (e instanceof AdminSetupError && e.code === 'already_set_up') {
        setAlready(true);
        latest.current.onAlreadySetUp?.();
        setBusy(false);
        return;
      }
      const message = e instanceof AdminSetupError ? refusals[e.code] : undefined;
      if (message) setError(message);
      else latest.current.toast.show("Couldn't set up AI. Try again.", { tone: 'error' });
    }
    setBusy(false);
  }, [adminSetup, local, apiKey, address, deny]);

  const setPrimary = step?.setPrimary;
  const next = step?.next;
  useEffect(() => {
    if (!setPrimary || !next) return;
    if (choice === 'later' || done) setPrimary({ label: 'Next', onPress: next });
    else setPrimary({ label: local ? 'Check address' : 'Check key', busy, onPress: check });
  }, [setPrimary, next, choice, done, local, busy, check]);
  useEffect(() => () => setPrimary?.(null), [setPrimary]);

  return (
    <View style={styles.root} testID="ai-provider-setup">
      <View style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
        {options.map((option, i) => (
          <Tappable
            key={option.id}
            shape="row"
            accessibilityRole="radio"
            accessibilityState={{ checked: choice === option.id }}
            accessibilityLabel={option.title}
            onPress={() => {
              if (frozen) return;
              setChoice(option.id);
              setError(null);
            }}
            style={[styles.option, i > 0 && { borderTopWidth: 1, borderColor: colors.edge }]}
          >
            <View
              style={[
                styles.radio,
                { borderColor: choice === option.id ? colors.signal : colors.edgeStrong },
              ]}
            >
              {choice === option.id ? (
                <View style={[styles.dot, { backgroundColor: colors.signal }]} />
              ) : null}
            </View>
            <View style={styles.text}>
              <Text style={[type.body, { color: colors.ink, fontFamily: fonts.bold }]}>
                {option.title}
              </Text>
              <Text style={[type.small, { color: colors.inkMuted }]}>{option.detail}</Text>
            </View>
            {option.where ? <WherePill where={option.where} /> : null}
          </Tappable>
        ))}
      </View>

      {choice !== 'later' && !done ? (
        <>
          <Text {...chromeText} style={[type.small, styles.label, { color: colors.inkMuted }]}>
            {local ? 'Server address' : 'OpenRouter key'}
          </Text>
          <View
            style={[
              styles.input,
              styles.field,
              {
                backgroundColor: colors.panel,
                borderColor: error ? colors.danger : colors.edgeStrong,
              },
            ]}
          >
            <TextInput
              accessibilityLabel={local ? 'Server address' : 'OpenRouter key'}
              style={[type.body, styles.fieldText, { color: colors.ink }]}
              value={local ? address : apiKey}
              editable={!busy}
              onChangeText={(text) => {
                if (busy) return;
                (local ? setAddress : setApiKey)(text);
                setError(null);
              }}
              placeholder={local ? 'http://192.168.1.20:11434' : 'sk-or-v1-...'}
              placeholderTextColor={colors.inkMuted}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry={!local}
              keyboardType={local ? 'url' : 'default'}
            />
            {local ? null : (
              <Button
                label="Paste"
                variant="secondary"
                size="small"
                onPress={async () => {
                  if (busy) return;
                  setApiKey((await Clipboard.getStringAsync()).trim());
                  setError(null);
                }}
              />
            )}
          </View>
          {error ? (
            <Text
              accessibilityRole="alert"
              style={[type.small, styles.message, { color: colors.danger }]}
            >
              {error}
            </Text>
          ) : null}
          {local ? null : (
            <View
              style={[styles.privacy, { backgroundColor: colors.panel, borderColor: colors.edge }]}
            >
              <Text
                style={[
                  type.body,
                  styles.privacyText,
                  { color: colors.ink, fontFamily: fonts.bold },
                ]}
              >
                {"Only hosts that don't keep the text"}
              </Text>
              <Toggle
                value={deny}
                onChange={async (value) => {
                  if (!busy) setDeny(value);
                }}
                accessibilityLabel="Only hosts that don't keep the text"
              />
            </View>
          )}
        </>
      ) : null}

      {result ? (
        <View style={styles.picks}>
          <Text style={[type.small, { color: colors.ok }]}>
            {`Clean-up: ${result.cleanup.label}`}
          </Text>
          <Text style={[type.small, { color: colors.ok }]}>
            {`Summary: ${result.summary.label}`}
          </Text>
          <Text style={[type.small, { color: colors.inkMuted }]}>
            {"Saved. You can change this in the web app's Settings."}
          </Text>
        </View>
      ) : null}
      {already ? (
        <Text
          accessibilityRole="alert"
          style={[type.small, styles.message, { color: colors.inkMuted }]}
        >
          {"This server already has an AI provider. You can change it in the web app's Settings."}
        </Text>
      ) : null}

      {!step && choice !== 'later' && !done ? (
        <View style={styles.button}>
          <Button
            label={local ? 'Check address' : 'Check key'}
            variant="primary"
            busy={busy}
            onPress={check}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.m },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, overflow: 'hidden' },
  option: { flexDirection: 'row', alignItems: 'center', gap: space.l, padding: space.l },
  radio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 12, height: 12, borderRadius: 6 },
  text: { flex: 1, gap: space.xs },
  label: { paddingHorizontal: space.xs, fontFamily: fonts.bold, marginTop: space.s },
  input: { borderWidth: 1, borderRadius: radius.card },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingHorizontal: space.l,
    minHeight: size.listRow2,
  },
  fieldText: { flex: 1, paddingVertical: space.m },
  message: { paddingHorizontal: space.xs },
  privacy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.l,
    padding: space.l,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.card,
  },
  privacyText: { flex: 1 },
  picks: { gap: space.xs, paddingHorizontal: space.xs },
  button: { paddingTop: space.s },
});
