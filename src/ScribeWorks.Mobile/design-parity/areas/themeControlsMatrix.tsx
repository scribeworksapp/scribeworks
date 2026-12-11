// The control-state matrix of design/scr-1133-phone-density/png/interaction-light.png: each C4 control at rest,
// pressed, busy and disabled. Pressed is React Native's own testOnly_pressed prop.
import { ScrollView, Text, View } from 'react-native';
import { Button, Chip, IconButton, ListRow, Toggle, type ButtonProps } from '../../src/theme';
import { useTheme } from '../../src/theme/useTheme';
import { space, type } from '../../src/theme/tokens';
const states = ['rest', 'pressed', 'busy', 'disabled'] as const;
type State = (typeof states)[number];

const noop = () => undefined;
const save = () => Promise.resolve();

function buttonFor(
  variant: ButtonProps['variant'],
  label: string,
  busyLabel: string,
  state: State,
) {
  return (
    <Button
      testID={`matrix-${variant}-${state}`}
      variant={variant}
      label={label}
      busyLabel={busyLabel}
      busy={state === 'busy'}
      disabled={state === 'disabled'}
      testOnly_pressed={state === 'pressed'}
      onPress={noop}
    />
  );
}

function controlFor(control: string, state: State) {
  switch (control) {
    case 'Primary button':
      return buttonFor('primary', 'Upload now', 'Uploading...', state);
    case 'Secondary button':
      return buttonFor('secondary', 'Try again', 'Trying...', state);
    case 'Icon button':
      return state === 'busy' ? null : (
        <IconButton
          icon="more"
          accessibilityLabel={`More ${state}`}
          onPress={noop}
          testID={`matrix-icon-${state}`}
          disabled={state === 'disabled'}
          testOnly_pressed={state === 'pressed'}
        />
      );
    case 'List row':
      return (
        <ListRow
          testID={`matrix-row-${state}`}
          title="Model"
          detail="On this phone"
          value="Parakeet"
          chevron
          busy={state === 'busy'}
          disabled={state === 'disabled'}
          testOnly_pressed={state === 'pressed'}
          onPress={noop}
        />
      );
    case 'Chip':
      return state === 'busy' ? null : (
        <Chip
          testID={`matrix-chip-${state}`}
          label="Recorder 5"
          disabled={state === 'disabled'}
          testOnly_pressed={state === 'pressed'}
          onPress={noop}
        />
      );
    default:
      return (
        <Toggle
          testID={`matrix-toggle-${state}`}
          value={state === 'busy'}
          onChange={save}
          accessibilityLabel={`Toggle ${state}`}
          disabled={state === 'disabled'}
          testOnly_pressed={state === 'pressed'}
        />
      );
  }
}

const controls = [
  'Primary button',
  'Secondary button',
  'Icon button',
  'List row',
  'Chip',
  'Toggle',
];

export default function InteractionMatrix() {
  const { colors } = useTheme();
  return (
    <ScrollView
      style={{ backgroundColor: colors.ground }}
      contentContainerStyle={{ padding: space.edge, gap: space.m }}
    >
      {controls.map((control) => (
        <View key={control} style={{ gap: space.xs }}>
          <Text style={[type.caption, { color: colors.inkMuted }]}>{control}</Text>
          {states.map((state) => (
            <View key={state} style={{ alignItems: 'flex-start' }}>
              {controlFor(control, state)}
            </View>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}
