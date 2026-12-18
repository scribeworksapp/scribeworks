import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { fakeOptions, fakeOptionsOff } from '../../../core/transcription/fakeTranscriptionApi';
import { createFakeModelStore } from '../../../core/transcribe/fakeTranscribe';
import { createFakeServerTranscriptionSettings } from '../../../core/transcription/fakeServerTranscriptionSettings';
import type {
  SpeechModelOption,
  TranscriptionOptions,
} from '../../../core/transcription/TranscriptionApi';
import type { TranscriptionOptionsStore } from '../../../core/transcription/TranscriptionOptionsStore';
import { ServicesProvider } from '../../../services/ServicesProvider';
import { useLanguagesSummary } from '../../../settings/summaries/languages';
import { ToastProvider } from '../../../theme';
import { SpeechModelSection } from './SpeechModelSection';
import {
  ServerTranscriptionSection,
  useServerTranscriptionVisible,
} from './ServerTranscriptionSection';

jest.mock('./server/ServerModelSheet', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    ServerModelSheet: ({
      open,
      options,
      selected,
      onPick,
    }: import('./server/ServerModelSheet').ServerModelSheetProps) =>
      open ? (
        <>
          <Text>model sheet</Text>
          <Text>{`selected ${selected}`}</Text>
          {options.models.map((m) => (
            <Text key={m.ref} onPress={() => onPick(m)}>{`pick ${m.ref}`}</Text>
          ))}
        </>
      ) : null,
  };
});

const local = fakeOptions.models[0];
const cloud = fakeOptions.models[1];
const otherLocal: SpeechModelOption = {
  ...local,
  ref: 'local/other',
  name: 'Other model',
  isDefault: false,
};

// An options store the test drives: what it holds, and when its read finishes or fails.
function optionsStore(initial: TranscriptionOptions | null) {
  let view = initial;
  const listeners = new Set<() => void>();
  const reads: { resolve: (next: TranscriptionOptions | null) => void; reject: () => void }[] = [];
  const show = (next: TranscriptionOptions | null) => {
    view = next;
    listeners.forEach((l) => l());
  };
  const store: TranscriptionOptionsStore = {
    get: () => view,
    ready: async () => undefined,
    subscribe: (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    refresh: () =>
      new Promise<void>((resolve, reject) => {
        reads.push({
          resolve: (next) => {
            show(next);
            resolve();
          },
          reject: () => reject(new Error('offline')),
        });
      }),
  };
  return { store, reads, show };
}

function setup(
  options: TranscriptionOptions | null,
  setting: { on?: boolean; model?: string | null } = {},
) {
  const settings = createFakeServerTranscriptionSettings(setting);
  const realSet = settings.set.bind(settings);
  const set = jest.spyOn(settings, 'set');
  const driven = optionsStore(options);
  const models = createFakeModelStore();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ToastProvider>
      <ServicesProvider
        overrides={{
          models,
          serverTranscriptionSettings: settings,
          transcriptionOptions: driven.store,
        }}
      >
        {children}
      </ServicesProvider>
    </ToastProvider>
  );
  return { settings, set, realSet, models, wrapper, ...driven };
}

const withModels = (models: SpeechModelOption[], defaultRef: string | null) => ({
  ...fakeOptions,
  models,
  defaultRef,
});

const switchRow = () => screen.getByRole('switch', { name: 'Transcribe on your server' });

describe('Transcribe on your server', () => {
  it('writes the setting once per tap and keeps it when a slow options request answers later', async () => {
    const { settings, set, realSet, wrapper, reads } = setup(fakeOptions);
    let finish: () => void = () => undefined;
    const slow = new Promise<void>((resolve) => (finish = resolve));
    set.mockImplementationOnce(async (patch) => {
      await slow;
      return realSet(patch);
    });
    await render(<ServerTranscriptionSection />, { wrapper });
    await fireEvent.press(switchRow());
    // A second tap while the first is still saving is not a second write.
    await fireEvent.press(switchRow());
    await act(async () => finish());
    expect(set).toHaveBeenCalledTimes(1);
    expect(set).toHaveBeenCalledWith({ on: true });

    await act(async () => reads.forEach((r) => r.resolve(fakeOptions)));
    expect(settings.get().on).toBe(true);
    expect(switchRow()).toHaveProp(
      'accessibilityState',
      expect.objectContaining({ checked: true }),
    );
    expect(set).toHaveBeenCalledTimes(1);
  });

  it('writes off when it is turned off again', async () => {
    const { settings, wrapper } = setup(fakeOptions, { on: true });
    await render(<ServerTranscriptionSection />, { wrapper });
    await fireEvent.press(switchRow());
    expect(settings.get().on).toBe(false);
  });

  it('gives the switch a label, a hint and a disabled state a screen reader can use', async () => {
    const { wrapper } = setup(fakeOptions);
    await render(<ServerTranscriptionSection />, { wrapper });
    expect(switchRow()).toHaveProp('accessibilityHint', expect.stringContaining('your server'));
  });

  it('greys the row with the admin text when the server stops offering it, and keeps the choice', async () => {
    const { settings, set, wrapper } = setup(fakeOptionsOff, { on: true, model: local.ref });
    await render(<ServerTranscriptionSection />, { wrapper });
    const words = `${fakeOptionsOff.offLabel} Recordings are transcribed on this phone.`;
    expect(screen.getByText(words)).toBeOnTheScreen();
    expect(switchRow()).toHaveProp(
      'accessibilityState',
      expect.objectContaining({ disabled: true, checked: false }),
    );
    expect(switchRow()).toHaveProp('accessibilityHint', words);
    expect(screen.queryByTestId('server-model-row')).not.toBeOnTheScreen();
    await fireEvent.press(switchRow());
    expect(set).not.toHaveBeenCalled();
    expect(settings.get()).toMatchObject({ on: true, model: local.ref });
  });

  it.each([
    ['the server offers nothing and the person never turned it on', fakeOptionsOff, {}, false],
    ['the server has not answered and it was never on', null, {}, false],
    ['the server offers nothing but the person had it on', fakeOptionsOff, { on: true }, true],
    ['the server has not answered and it was on', null, { on: true }, true],
    ['the server offers it', fakeOptions, {}, true],
  ])('visibility when %s', async (_name, options, setting, visible) => {
    const { wrapper } = setup(options, setting);
    const hook = await renderHook(useServerTranscriptionVisible, { wrapper });
    expect(hook.result.current).toBe(visible);
  });

  it('opens the model sheet from the model row', async () => {
    const { wrapper } = setup(fakeOptions, { on: true });
    await render(<ServerTranscriptionSection />, { wrapper });
    expect(screen.queryByText('model sheet')).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('server-model-row'));
    expect(screen.getByText('model sheet')).toBeOnTheScreen();
  });

  it('says what the server says about the default model, and where the audio goes', async () => {
    const { wrapper } = setup(fakeOptions, { on: true });
    await render(<ServerTranscriptionSection />, { wrapper });
    expect(screen.getByText(local.name)).toBeOnTheScreen();
    expect(screen.getByText(`${local.detailLabel} · your server's default`)).toBeOnTheScreen();
    expect(screen.getByText(/goes to scribe.example.test to be transcribed/)).toBeOnTheScreen();
  });

  it('S2: explains the default when the picked model is no longer offered', async () => {
    const { wrapper } = setup(fakeOptions, { on: true, model: 'local/gone' });
    await render(<ServerTranscriptionSection />, { wrapper });
    expect(
      screen.getByText("Your server's default. The model you picked isn't offered any more"),
    ).toBeOnTheScreen();
  });

  it('S3: explains the default when cloud models are turned off', async () => {
    const { wrapper } = setup(withModels([local], local.ref), { on: true, model: cloud.ref });
    await render(<ServerTranscriptionSection />, { wrapper });
    expect(
      screen.getByText("Your server's default. Cloud models are turned off on your server"),
    ).toBeOnTheScreen();
  });

  it('does not claim a cloud model that needs consent is in use', async () => {
    const { wrapper } = setup(fakeOptions, { on: true, model: cloud.ref });
    await render(<ServerTranscriptionSection />, { wrapper });
    expect(screen.queryByText(cloud.name)).not.toBeOnTheScreen();
    expect(screen.getByText(local.name)).toBeOnTheScreen();
    expect(screen.getByText(/needs your OK to send audio to OpenRouter/)).toBeOnTheScreen();
  });

  it('shows what a recording would get when the default is unusable, with no default claim', async () => {
    const options = withModels([{ ...cloud }, otherLocal], cloud.ref);
    const { wrapper } = setup(options, { on: true, model: cloud.ref });
    await render(<ServerTranscriptionSection />, { wrapper });
    expect(screen.getByText('Other model')).toBeOnTheScreen();
    expect(screen.queryByText(/Your server's default/)).not.toBeOnTheScreen();
  });

  it('asks for a model when none can be used yet, and the row opens the sheet', async () => {
    const options = withModels([cloud], null);
    const { wrapper } = setup(options, { on: true });
    await render(<ServerTranscriptionSection />, { wrapper });
    expect(screen.getByText('Pick a model')).toBeOnTheScreen();
    expect(screen.queryByText(cloud.name)).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('server-model-row'));
    expect(screen.getByText('model sheet')).toBeOnTheScreen();
  });

  it.each([['still loading', null]])(
    'keeps the setting on and claims no model while the options are %s',
    async (_name, options) => {
      const { settings, set, wrapper } = setup(options, { on: true, model: local.ref });
      await render(<ServerTranscriptionSection />, { wrapper });
      expect(switchRow()).toHaveProp(
        'accessibilityState',
        expect.objectContaining({ checked: true, disabled: false }),
      );
      expect(screen.queryByTestId('server-model-row')).not.toBeOnTheScreen();
      expect(screen.queryByText(/goes to/)).not.toBeOnTheScreen();
      expect(set).not.toHaveBeenCalled();
      expect(settings.get().on).toBe(true);
    },
  );

  it('keeps the setting on when the options request fails', async () => {
    const { settings, wrapper, reads } = setup(null, { on: true });
    await render(<ServerTranscriptionSection />, { wrapper });
    await act(async () => {
      reads.forEach((r) => r.reject());
    });
    expect(switchRow()).toHaveProp(
      'accessibilityState',
      expect.objectContaining({ checked: true }),
    );
    expect(settings.get().on).toBe(true);
  });

  it('keeps the setting off when the options never load', async () => {
    const { settings, set, wrapper, reads } = setup(null);
    const visible = await renderHook(useServerTranscriptionVisible, { wrapper });
    await act(async () => {
      reads.forEach((r) => r.reject());
    });
    expect(visible.result.current).toBe(false);
    expect(settings.get().on).toBe(false);
    expect(set).not.toHaveBeenCalled();
  });

  it('draws the model row once the options arrive, without turning the setting off', async () => {
    const { settings, wrapper, show } = setup(null, { on: true });
    await render(<ServerTranscriptionSection />, { wrapper });
    await act(async () => show(fakeOptions));
    expect(screen.getByText(local.name)).toBeOnTheScreen();
    expect(settings.get().on).toBe(true);
  });
});

describe('A switch that can not be saved', () => {
  it('goes back and says so', async () => {
    const { settings, set, wrapper } = setup(fakeOptions);
    set.mockRejectedValueOnce(new Error('disk full'));
    await render(<ServerTranscriptionSection />, { wrapper });
    await fireEvent.press(switchRow());
    expect(screen.getByText("Couldn't save that. Try again.")).toBeOnTheScreen();
    expect(switchRow()).toHaveProp(
      'accessibilityState',
      expect.objectContaining({ checked: false }),
    );
    expect(settings.get().on).toBe(false);
  });
});

describe('A cloud model the person agreed to', () => {
  it('is marked Cloud and says where the audio is sent on to', async () => {
    const agreed = { ...cloud, needsConsent: false };
    const options = withModels([local, agreed], local.ref);
    const { wrapper } = setup(options, { on: true, model: cloud.ref });
    await render(<ServerTranscriptionSection />, { wrapper });
    expect(screen.getByText(cloud.name)).toBeOnTheScreen();
    expect(screen.getByText('Cloud')).toBeOnTheScreen();
    const on = `It is then sent on to ${cloud.providerName} (${cloud.providerHost}).`;
    expect(screen.getByText(on, { exact: false })).toBeOnTheScreen();
  });
});

describe('Picking a model', () => {
  it('marks the model a recording gets, saves the pick and shows it', async () => {
    const options = withModels([local, otherLocal], local.ref);
    const { settings, wrapper } = setup(options, { on: true, model: 'local/gone' });
    await render(<ServerTranscriptionSection />, { wrapper });
    await fireEvent.press(screen.getByTestId('server-model-row'));
    expect(screen.getByText(`selected ${local.ref}`)).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('pick local/other'));
    expect(settings.get().model).toBe('local/other');
    expect(screen.getByText('Other model')).toBeOnTheScreen();
    expect(screen.queryByText('model sheet')).not.toBeOnTheScreen();
  });

  it('says so when the pick could not be saved', async () => {
    const options = withModels([local, otherLocal], local.ref);
    const { set, wrapper } = setup(options, { on: true });
    set.mockRejectedValueOnce(new Error('disk full'));
    await render(<ServerTranscriptionSection />, { wrapper });
    await fireEvent.press(screen.getByTestId('server-model-row'));
    await fireEvent.press(screen.getByText('pick local/other'));
    expect(screen.getByText("Couldn't save that. Try again.")).toBeOnTheScreen();
    expect(screen.getByText(local.name)).toBeOnTheScreen();
  });
});

describe('Speech model row beside it', () => {
  const renderSpeech = (setup_: ReturnType<typeof setup>) =>
    render(<SpeechModelSection />, { wrapper: setup_.wrapper });

  it('says the phone model is only for Transcribe on this phone while the server is in use', async () => {
    await renderSpeech(setup(fakeOptions, { on: true }));
    expect(screen.getByText('On this phone: Whisper small')).toBeOnTheScreen();
    expect(
      screen.getByText('Used only when you choose Transcribe on this phone'),
    ).toBeOnTheScreen();
  });

  it.each([
    ['the switch is off', fakeOptions, {}],
    ['the options have not loaded', null, { on: true }],
    ['the server does not offer it', fakeOptionsOff, { on: true }],
    ['no model can be used', withModels([cloud], null), { on: true }],
  ])('is as today when %s', async (_name, options, setting) => {
    await renderSpeech(setup(options, setting));
    expect(screen.getByText('Whisper small')).toBeOnTheScreen();
    expect(screen.queryByText(/On this phone:/)).not.toBeOnTheScreen();
  });

  it('does not ask for a phone model while the server is in use', async () => {
    const thaiOnly = async (store: ReturnType<typeof setup>['models']) => {
      await store.setLanguages([{ code: 'en', on: true }]);
      await store.select('gigaspeech2-thai');
    };
    const phone = setup(fakeOptions);
    await thaiOnly(phone.models);
    const view = await renderSpeech(phone);
    expect(screen.getByTestId('model-missing-default')).toBeOnTheScreen();
    await view.unmount();

    const server = setup(fakeOptions, { on: true });
    await thaiOnly(server.models);
    const { rerender } = await renderSpeech(server);
    expect(screen.queryByTestId('model-missing-default')).not.toBeOnTheScreen();

    server.models.state = () => ({ status: 'downloading', progress: 0.4 });
    await rerender(<SpeechModelSection />);
    expect(screen.getByTestId('speech-model-progress')).toBeOnTheScreen();
    expect(screen.queryByTestId('model-missing-default')).not.toBeOnTheScreen();
  });

  it.each([
    ['names the server when it is in use', { on: true }, 'Any language · On your server', false],
    ['asks for a phone model when it is not', {}, 'No speech model yet', true],
  ])('the Settings list %s', async (_name, setting, text, needsAction) => {
    const world = setup(fakeOptions, setting);
    world.models.state = () => ({ status: 'missing', progress: 0 });
    const { result } = await renderHook(useLanguagesSummary, { wrapper: world.wrapper });
    expect(result.current).toEqual({ text, needsAction });
  });
});
