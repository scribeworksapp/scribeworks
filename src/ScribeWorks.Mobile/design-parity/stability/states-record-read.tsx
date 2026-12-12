import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { harness } from '../harnessState';
import { PassageView } from '../../src/screens/voice/read/PassageView';
import { TestItPanel } from '../../src/screens/voice/read/TestItPanel';
import type { UseEnrolment } from '../../src/screens/voice/read/useEnrolment';
import type { UseTestIt } from '../../src/screens/voice/read/useTestIt';
import { space } from '../../src/theme';
import { FinishingSteps, type StepState } from '../../src/screens/signIn/FinishingSteps';
import type { Problem } from '../../src/screens/voice/read/problems';
import type { ChunkResult } from '../../src/core/voice/types';

// The voice profile's reading views, drawn with the state ?live= names, so a sweep steps through the phases a person can
// reach without recording. ?live= is `<phase>:<part>` for the reading (ready, recording, sending, creating, retryCreate,
// notice, problem) and a word for Test it (idle, recording, sending, strong, ok, weak, problem).

const passages = [
  "The train to the coast leaves at twenty past nine. If it's sunny, we'll walk along the cliffs to the lighthouse and have lunch at the café by the harbour.",
  'On Saturday morning we picked up fresh bread from the corner bakery and carried it down to the river. A few small boats drifted past while we sat on the wall and shared an apple.',
  'My neighbour grows tomatoes behind the old garage, and every summer she leaves a basket by our gate. We usually cook them with garlic and a little oil, then eat outside.',
];

const result = (step: number): ChunkResult => ({
  step,
  accepted: true,
  reason: null,
  reasonLabel: null,
  speechMs: 9_000,
  totalSpeechMs: step * 9_000,
  neededMs: 30_000,
  minimumMs: 20_000,
  ready: false,
});

const offline: Problem = { line: "Couldn't reach the server. Check your connection." };

function enrolment(live: string): UseEnrolment {
  const [word, part] = live.split(':');
  const step = Number(part || 1);
  const phase = (['recording', 'sending', 'creating', 'retryCreate'] as const).find(
    (p) => p === word,
  );
  const noop = async () => undefined;
  return {
    step,
    phase: phase ?? 'ready',
    level: 0.6,
    // Part 3's result stays once it is sent and the profile is being made.
    progress:
      phase === 'creating' || phase === 'retryCreate'
        ? result(step)
        : step > 1
          ? result(step - 1)
          : null,
    notice:
      word === 'notice'
        ? { title: `Part ${step} wasn't kept`, reason: 'Too noisy, find a quieter place' }
        : null,
    problem: word === 'problem' || word === 'retryCreate' ? offline : null,
    page: null,
    toggle: noop,
    retryCreate: noop,
    close: noop,
  };
}

function testIt(live: string): UseTestIt {
  const noop = async () => undefined;
  return {
    phase: live === 'recording' ? 'recording' : live === 'sending' ? 'sending' : 'idle',
    level: 0.6,
    result:
      live === 'strong' || live === 'ok' || live === 'weak'
        ? { strength: live, label: `${live} match` }
        : null,
    problem: live === 'problem' ? offline : null,
    toggle: noop,
    close: noop,
  };
}

// As the screen's own frame: a scrolling page with the screen's padding and gap.
function Frame({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView contentContainerStyle={styles.content} testID="read-frame">
      {children}
    </ScrollView>
  );
}

export function ReadHarness() {
  const live = harness.live ?? 'ready:1';
  const state = enrolment(live);
  return (
    <Frame>
      <PassageView enrolment={state} passages={passages} onBack={() => undefined} />
    </Frame>
  );
}

export function TestItHarness() {
  const live = harness.live ?? 'idle';
  return (
    <Frame>
      <Text testID="test-it-before" style={styles.before}>
        Voice profile ready
      </Text>
      <TestItPanel test={testIt(live)} onBack={() => undefined} />
      <View testID="test-it-after" style={styles.after}>
        <Text>Done</Text>
      </View>
    </Frame>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, paddingHorizontal: space.edge, gap: space.m },
  before: { textAlign: 'center' },
  after: { marginTop: 'auto' },
  finishing: { paddingHorizontal: space.xxl, paddingTop: space.xxl, gap: space.s },
});

// The sign-in's steps (?live= is four letters, one per step: w waiting, r running, d done, f failed; a ":details" suffix adds
// the name and email the last step is given).
export function FinishingHarness() {
  const [letters, extra] = (harness.live ?? 'wwww').split(':');
  const state = (i: number) =>
    ({ w: 'waiting', r: 'running', d: 'done', f: 'failed' })[letters[i]] as StepState;
  return (
    <View style={styles.finishing}>
      <View testID="finishing-wrap">
        <FinishingSteps
          server={state(0)}
          signedIn={state(1)}
          phoneKey={state(2)}
          ready={state(3)}
          host="scribe.example.com"
          {...(extra === 'details'
            ? {
                name: 'Alexandria Montgomery-Fischer',
                email: 'alexandria.montgomery-fischer@example.com',
              }
            : {})}
        />
      </View>
      <Text testID="finishing-after">New accounts wait until an admin approves them.</Text>
    </View>
  );
}
