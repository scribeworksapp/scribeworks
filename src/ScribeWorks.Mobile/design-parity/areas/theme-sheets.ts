// screens.spec.ts imports the area files in plain Node, where the app's modules cannot load, so the theme and the
// react-native-web views are imported inside `seed` (which only the browser harness runs) and `Screen` is plain
// createElement. No JSX here: the file stays a .ts.
import { createElement as h, type ComponentType, type ReactNode } from 'react';
import type { Scenario } from '../scenario';

export const names = ['sheet-menu', 'sheet-options', 'sheet-form'] as const;

type Theme = typeof import('../../src/theme');
type Native = typeof import('react-native');
type Library = typeof import('@gorhom/bottom-sheet');
let ui: { theme: Theme; native: Native; library: Library } | undefined;

async function load() {
  ui ??= {
    theme: await import('../../src/theme'),
    native: await import('react-native'),
    library: await import('@gorhom/bottom-sheet'),
  };
  return ui;
}

const noop = () => undefined;

// A page behind the sheet, so the backdrop has something to dim.
function behind(title: string): ReactNode {
  const { theme, native } = ui!;
  const Behind: ComponentType = () => {
    const { colors } = theme.useTheme();
    return h(
      native.View,
      { style: { flex: 1, padding: theme.space.edge, backgroundColor: colors.ground } },
      h(native.Text, { style: [theme.type.screen, { color: colors.ink }] }, title),
    );
  };
  return h(Behind);
}

function field(label: string, value: string): ReactNode {
  const { theme, native, library } = ui!;
  const Field: ComponentType = () => {
    const { colors } = theme.useTheme();
    return h(
      native.View,
      { style: { paddingHorizontal: theme.space.edge, paddingBottom: theme.space.m } },
      h(
        native.Text,
        {
          style: [
            theme.type.small,
            { color: colors.ink, fontFamily: theme.fonts.bold, paddingBottom: theme.space.xs },
          ],
        },
        label,
      ),
      h(library.BottomSheetTextInput, {
        defaultValue: value,
        style: [
          theme.type.body,
          {
            height: theme.size.button,
            paddingHorizontal: theme.space.m,
            borderWidth: 1,
            borderColor: colors.edgeStrong,
            borderRadius: theme.radius.control, // S3
            color: colors.ink,
          },
        ],
      }),
    );
  };
  return h(Field, { key: label });
}

function sheetScenario(
  ready: string,
  render: () => ReactNode,
): Pick<Scenario, 'Screen' | 'seed' | 'sheet'> {
  return {
    Screen: () => h(ComponentFragment, null, render()),
    seed: async () => {
      await load();
      return {};
    },
    sheet: { ready },
  };
}
const ComponentFragment = ({ children }: { children?: ReactNode }) =>
  h('div', { style: { display: 'contents' } }, children);

function row(props: Record<string, unknown>): ReactNode {
  return h(ui!.theme.SheetRow, { onPress: noop, key: String(props.label), ...props } as never);
}
function option(props: Record<string, unknown>): ReactNode {
  return h(ui!.theme.SheetOption, { onPress: noop, key: String(props.label), ...props } as never);
}
function sheet(title: string | undefined, children: ReactNode[], keyboard?: boolean): ReactNode {
  return h(ui!.theme.BottomSheet, { open: true, onClose: noop, title, keyboard, children });
}

export const scenarios: Record<(typeof names)[number], Scenario> = {
  // S1 of design/scr-1133-phone-density: a menu sheet of rows, with a detail and a danger row, drawn with fake rows.
  'sheet-menu': sheetScenario('Copy summary', () => [
    behind('Design review'),
    sheet(undefined, [
      row({ icon: 'copy', label: 'Copy summary' }),
      row({ icon: 'share', label: 'Share summary', detail: 'As text, to any app' }),
      row({ icon: 'share', label: 'Share transcript' }),
      row({ icon: 'edit', label: 'Rename' }),
      row({ icon: 'delete', label: 'Delete recording', danger: true }),
    ]),
  ]) as Scenario,
  // S2: a picker sheet with a title and one selected option.
  'sheet-options': sheetScenario('Parakeet TDT 0.6B', () => [
    behind('Settings'),
    sheet('Model', [
      option({
        label: 'Parakeet TDT 0.6B',
        detail: 'English only · 640 MB · fastest on this phone',
        selected: true,
      }),
      option({ label: 'Whisper small', detail: 'Multilingual · 466 MB', selected: false }),
      option({
        label: 'Whisper base',
        detail: 'Multilingual · 142 MB · less accurate',
        selected: false,
      }),
    ]),
  ]) as Scenario,
  // S3: a form sheet with inputs (the keyboard itself is a device check).
  'sheet-form': sheetScenario('Always write as', () => [
    behind('Design review'),
    sheet(
      'Always write as',
      [field('Heard as', 'cube control'), field('Write as', 'kubectl')],
      true,
    ),
  ]) as Scenario,
};
