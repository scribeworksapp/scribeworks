/* eslint-disable scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { fonts, useTheme } from '../../theme';

export type StepState = 'waiting' | 'running' | 'done' | 'failed';

export type StepName = 'server' | 'signedIn' | 'phoneKey' | 'ready';

// What the steps say about the server and the person, shown under their headings (P11). All optional: without them the lines
// read in general terms.
export interface FinishingDetails {
  host?: string;
  name?: string;
  email?: string;
}

export const finishingTestIds = {
  step: (name: StepName, state: StepState) => `finishing-step-${name}-${state}`,
  spinner: (name: StepName) => `finishing-spinner-${name}`,
  icon: (name: StepName) => `finishing-icon-${name}`,
  note: 'finishing-note',
} as const;

const stateWords: Record<StepState, string> = {
  waiting: 'Waiting',
  running: 'Working',
  done: 'Done',
  failed: 'Failed',
};

const order: StepName[] = ['server', 'signedIn', 'phoneKey', 'ready'];

function copy(name: StepName, { host, name: person, email }: FinishingDetails) {
  const server = host ?? 'this server';
  switch (name) {
    case 'server':
      return { heading: 'Server checked', detail: `${server} is a ScribeWorks server` };
    case 'signedIn':
      return {
        heading: person ? `Signed in as ${person}` : 'Signed in',
        detail: `${email ? `${email} · ` : ''}confirmed in the browser`,
      };
    case 'phoneKey':
      return {
        heading: "Getting this phone's key",
        detail: `Checks the reply came from ${server}`,
      };
    case 'ready':
      return { heading: 'Ready', detail: 'Opens Recordings' };
  }
}

// The steps after the browser hands back: server, signed in, phone key, ready. `phoneKey`, not `key`, which React reserves.
// Each step shows a number (waiting), a spinner (running), a tick (done) or a cross with the word Failed, so state is never
// colour alone (P11, design/scr-8-10-signin-sharing/png/p11-back-in-the-app-light.png).
export function FinishingSteps(props: Record<StepName, StepState> & FinishingDetails) {
  const { colors } = useTheme();
  return (
    <View>
      <View>
        {order.map((name, index) => {
          const state = props[name];
          const { heading, detail } = copy(name, props);
          const last = index === order.length - 1;
          const circle = {
            waiting: { bg: colors.ground, border: colors.edgeStrong, fg: colors.inkMuted },
            running: { bg: colors.ground, border: colors.ink, fg: colors.ink },
            done: { bg: colors.ok, border: colors.ok, fg: colors.panel },
            failed: { bg: colors.danger, border: colors.danger, fg: colors.panel },
          }[state];
          return (
            <View
              key={name}
              testID={finishingTestIds.step(name, state)}
              accessible
              accessibilityLabel={`${heading}. ${stateWords[state]}. ${detail}`}
              style={styles.step}
            >
              <View style={styles.rail}>
                <View
                  testID={finishingTestIds.icon(name)}
                  style={[
                    styles.circle,
                    { backgroundColor: circle.bg, borderColor: circle.border },
                  ]}
                >
                  {state === 'running' ? (
                    <ActivityIndicator
                      testID={finishingTestIds.spinner(name)}
                      size="small"
                      color={colors.info}
                    />
                  ) : (
                    <Text style={[styles.glyph, { color: circle.fg }]}>
                      {state === 'done' ? '✓' : state === 'failed' ? '✕' : String(index + 1)}
                    </Text>
                  )}
                </View>
                {last ? null : <View style={[styles.line, { borderColor: colors.edgeStrong }]} />}
              </View>
              <View style={styles.text}>
                <Text style={[styles.heading, { color: colors.ink }]}>
                  {heading}
                  {state === 'failed' ? ' · Failed' : ''}
                </Text>
                <Text style={[styles.detail, { color: colors.inkMuted }]}>{detail}</Text>
              </View>
            </View>
          );
        })}
      </View>
      <Text testID={finishingTestIds.note} style={[styles.note, { color: colors.inkMuted }]}>
        The key is kept in the phone&apos;s secure storage, and only works for this server.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  step: { flexDirection: 'row', gap: 10, paddingBottom: 12 },
  rail: { width: 26, alignItems: 'center' },
  circle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glyph: { fontSize: 12, lineHeight: 16, fontFamily: fonts.bold },
  line: { flex: 1, borderLeftWidth: 1.5, marginTop: 2, marginBottom: -12 },
  text: { flex: 1, gap: 2 },
  heading: { fontSize: 14, lineHeight: 20, fontFamily: fonts.semibold, paddingTop: 2 },
  detail: { fontSize: 12.5, lineHeight: 18, fontFamily: fonts.regular },
  note: { fontSize: 12, lineHeight: 17, textAlign: 'center', fontFamily: fonts.regular },
});
