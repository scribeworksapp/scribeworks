import { BackHandler } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { createFakeModelStore } from '../../../../core/transcribe/fakeTranscribe';
import { createFakeServerTranscriptionSettings } from '../../../../core/transcription/fakeServerTranscriptionSettings';
import {
  createFakeTranscriptionApi,
  fakeOptions,
  type FakeTranscriptionApi,
} from '../../../../core/transcription/fakeTranscriptionApi';
import type {
  SpeechModelOption,
  TranscriptionOptions,
} from '../../../../core/transcription/TranscriptionApi';
import type { TranscriptionOptionsStore } from '../../../../core/transcription/TranscriptionOptionsStore';
import { ApiFailure } from '../../../../core/upload/RecordingsApi';
import { ServicesProvider } from '../../../../services/ServicesProvider';
import { ServerModelSheet } from './ServerModelSheet';

const local = fakeOptions.models[0];
const cloud = fakeOptions.models[1];
const providerId = '6f1d3c52-a8e4-4b0f-9a7d-2b6c1e5f4a30';
const cohere: SpeechModelOption = {
  ...local,
  ref: 'local/cohere',
  name: 'Cohere Transcribe',
  isDefault: false,
  languages: ['en', 'de'],
  detailLabel: '14 languages',
};
const consented: SpeechModelOption = { ...cloud, needsConsent: false };

// The store the app has, over the fake server: it reads the fake's options each time.
function storeOver(api: FakeTranscriptionApi) {
  let view: TranscriptionOptions | null = null;
  const listeners = new Set<() => void>();
  const store: TranscriptionOptionsStore & { reads: number } = {
    reads: 0,
    get: () => view,
    ready: async () => undefined,
    subscribe: (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    refresh: async () => {
      store.reads += 1;
      view = await api.getOptions();
      listeners.forEach((l) => l());
    },
  };
  return store;
}

async function renderSheet(
  models: SpeechModelOption[] = fakeOptions.models,
  opts: { selected?: string | null; languages?: { code: string; on: boolean }[] } = {},
) {
  const api = createFakeTranscriptionApi({ models });
  const store = storeOver(api);
  await store.refresh();
  const modelStore = createFakeModelStore();
  await modelStore.setLanguages(
    opts.languages ?? [
      { code: 'en', on: true },
      { code: 'th', on: true },
    ],
  );
  const onPick = jest.fn();
  const onClose = jest.fn();
  const view = (options: TranscriptionOptions) => (
    <ServicesProvider
      overrides={{
        models: modelStore,
        transcriptionApi: api,
        transcriptionOptions: store,
        // Another account on this phone agreed to this provider: the phone's list says nothing about this person.
        serverTranscriptionSettings: createFakeServerTranscriptionSettings({
          on: true,
          consented: [providerId],
        }),
      }}
    >
      <ServerModelSheet
        open
        onClose={onClose}
        options={options}
        selected={opts.selected ?? null}
        onPick={onPick}
      />
    </ServicesProvider>
  );
  const { unmount } = await render(view(store.get()!));
  return { api, store, onPick, onClose, unmount };
}

const agree = () => fireEvent.press(screen.getByRole('button', { name: 'Send to OpenRouter' }));

describe('ServerModelSheet', () => {
  it('groups the models and badges them from what the server offers', async () => {
    await renderSheet([local, cohere, cloud]);
    expect(screen.getByText('Speech model on your server')).toBeOnTheScreen();
    expect(
      screen.getByText('For English and Thai, the languages you record in.'),
    ).toBeOnTheScreen();
    expect(screen.getByText('ON YOUR SERVER')).toBeOnTheScreen();
    expect(screen.getByText('CLOUD · AUDIO LEAVES YOUR SERVER')).toBeOnTheScreen();
    expect(screen.getByText('Best fit')).toBeOnTheScreen();
    expect(screen.getByText('Default')).toBeOnTheScreen();
    expect(screen.getByText('Cloud')).toBeOnTheScreen();
    expect(screen.getByText("14 languages · doesn't know Thai")).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: 'Cohere Transcribe' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: local.name })).toBeEnabled();
    expect(screen.getByText('A change applies to recordings made from now on.')).toBeOnTheScreen();
  });

  it('marks the model it is given as selected, and no other', async () => {
    await renderSheet([local, cohere, cloud], { selected: local.ref });
    expect(screen.getByRole('radio', { name: local.name })).toBeSelected();
    expect(screen.getByRole('radio', { name: cloud.name })).not.toBeSelected();
  });

  it('selects nothing when nothing is selected', async () => {
    await renderSheet([cloud], { selected: null });
    expect(screen.queryByRole('radio', { checked: true })).toBeNull();
  });

  it('never greys a model whose languages are not known', async () => {
    await renderSheet([local, { ...consented, languages: [] }]);
    const row = screen.getByRole('radio', { name: cloud.name });
    expect(row).toBeEnabled();
    expect(screen.queryByText(/doesn't know/)).toBeNull();
  });

  it('leaves the choice open when no model on the server knows every language', async () => {
    const { onPick } = await renderSheet([cohere, { ...consented, languages: [] }]);
    expect(screen.getByText("14 languages · doesn't know Thai")).toBeOnTheScreen();
    expect(screen.queryByText('Best fit')).toBeNull();
    await fireEvent.press(screen.getByRole('radio', { name: 'Cohere Transcribe' }));
    expect(onPick).toHaveBeenCalledWith(cohere);
  });

  it('reads the badges out with the detail', async () => {
    await renderSheet([local, cohere, cloud]);
    expect(screen.getByRole('radio', { name: local.name })).toHaveProp(
      'accessibilityHint',
      expect.stringMatching(/Best fit.*Default/),
    );
    expect(screen.getByRole('radio', { name: cloud.name })).toHaveProp(
      'accessibilityHint',
      expect.stringMatching(/^Cloud · /),
    );
  });

  it('picks nothing when the screen goes while the OK is being saved', async () => {
    const { api, onPick, unmount } = await renderSheet();
    let saved = () => {};
    const giveConsent = api.giveConsent.bind(api);
    api.giveConsent = async (id) => {
      await new Promise<void>((resolve) => (saved = resolve));
      return giveConsent(id);
    };
    await fireEvent.press(screen.getByRole('radio', { name: cloud.name }));
    await agree();
    await unmount();
    await act(async () => saved());
    expect(api.consents).toEqual([providerId]);
    expect(onPick).not.toHaveBeenCalled();
  });

  it('picks a server model at once', async () => {
    const { onPick, api } = await renderSheet();
    await fireEvent.press(screen.getByRole('radio', { name: local.name }));
    expect(onPick).toHaveBeenCalledWith(local);
    expect(api.consents).toEqual([]);
  });

  it('picks a cloud model that was agreed to at once', async () => {
    const { onPick, api } = await renderSheet([local, consented]);
    await fireEvent.press(screen.getByRole('radio', { name: cloud.name }));
    expect(onPick).toHaveBeenCalledWith(consented);
    expect(api.consents).toEqual([]);
    expect(screen.queryByText('Send meeting audio to OpenRouter?')).toBeNull();
  });

  it('asks before a cloud model, even for a provider this phone has a record of', async () => {
    const { onPick, api } = await renderSheet();
    await fireEvent.press(screen.getByRole('radio', { name: cloud.name }));
    expect(screen.getByText('Send meeting audio to OpenRouter?')).toBeOnTheScreen();
    expect(
      screen.getByText(
        /Your meeting audio will be sent to OpenRouter \(openrouter\.ai\).* to be transcribed/,
      ),
    ).toBeOnTheScreen();
    expect(screen.getByRole('link', { name: "OpenRouter's data policy" })).toBeOnTheScreen();
    expect(onPick).not.toHaveBeenCalled();
    expect(api.consents).toEqual([]);
  });

  it.each([
    [
      true,
      /sent to OpenRouter \(openrouter\.ai\), which passes it to the company that runs the model, to be transcribed/,
    ],
    [false, /sent to OpenRouter \(openrouter\.ai\) to be transcribed/],
  ])('says whether the provider passes the audio on (%s)', async (passesOn, text) => {
    await renderSheet([local, { ...cloud, passesOn }]);
    await fireEvent.press(screen.getByRole('radio', { name: cloud.name }));
    expect(screen.getByText(text)).toBeOnTheScreen();
  });

  it('saves the OK, then the pick, once, and the options show it', async () => {
    const { onPick, api, store } = await renderSheet();
    const order: string[] = [];
    const give = api.giveConsent;
    api.giveConsent = async (id) => {
      order.push('consent');
      return give(id);
    };
    onPick.mockImplementation(() => order.push('pick'));
    await fireEvent.press(screen.getByRole('radio', { name: cloud.name }));
    await agree();
    await waitFor(() => expect(onPick).toHaveBeenCalledTimes(1));
    expect(order).toEqual(['consent', 'pick']);
    expect(api.consents).toEqual([providerId]);
    expect(onPick).toHaveBeenCalledWith(cloud);
    expect(store.get()?.models.find((m) => m.ref === cloud.ref)?.needsConsent).toBe(false);
  });

  it('takes one tap for one request', async () => {
    const { onPick, api } = await renderSheet();
    let release: () => void = () => undefined;
    const give = api.giveConsent;
    api.giveConsent = (id) => new Promise((resolve) => (release = () => resolve(give(id))));
    const spy = jest.spyOn(api, 'giveConsent');
    await fireEvent.press(screen.getByRole('radio', { name: cloud.name }));
    await agree();
    await agree();
    expect(spy).toHaveBeenCalledTimes(1);
    await act(async () => {
      release();
    });
    await waitFor(() => expect(onPick).toHaveBeenCalledTimes(1));
  });

  it('leaves everything as it was when the person uses a server model instead', async () => {
    const { onPick, api } = await renderSheet();
    await fireEvent.press(screen.getByRole('radio', { name: cloud.name }));
    await fireEvent.press(screen.getByRole('button', { name: 'Use a server model' }));
    expect(screen.queryByText('Send meeting audio to OpenRouter?')).toBeNull();
    expect(screen.getByRole('radio', { name: local.name })).toBeOnTheScreen();
    expect(onPick).not.toHaveBeenCalled();
    expect(api.consents).toEqual([]);
  });

  it('offers no way back when the server has no model of its own', async () => {
    await renderSheet([cloud]);
    await fireEvent.press(screen.getByRole('radio', { name: cloud.name }));
    expect(screen.getByRole('button', { name: 'Send to OpenRouter' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Use a server model' })).toBeNull();
  });

  it('leaves the policy link out when there is no address, and names the host', async () => {
    await renderSheet([local, { ...cloud, policyUrl: null }]);
    await fireEvent.press(screen.getByRole('radio', { name: cloud.name }));
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getAllByText(/openrouter\.ai/).length).toBeGreaterThan(0);
  });

  it('keeps the sheet open, says so and saves nothing when the OK is not saved', async () => {
    const { onPick, api } = await renderSheet();
    api.failWith = new ApiFailure('offline');
    await fireEvent.press(screen.getByRole('radio', { name: cloud.name }));
    await agree();
    expect(await screen.findByText(/Couldn't reach your server to save your OK/)).toBeOnTheScreen();
    expect(screen.getByText(/Nothing was sent, and your model hasn't changed/)).toBeOnTheScreen();
    expect(onPick).not.toHaveBeenCalled();
    expect(screen.getByText('Send meeting audio to OpenRouter?')).toBeOnTheScreen();
    // The button works again.
    api.failWith = null;
    await agree();
    await waitFor(() => expect(onPick).toHaveBeenCalledWith(cloud));
  });

  it('says so when the server refuses the OK', async () => {
    const { onPick, api } = await renderSheet();
    api.failWith = new ApiFailure('client', 409, 'cloud_speech_off (409)');
    await fireEvent.press(screen.getByRole('radio', { name: cloud.name }));
    await agree();
    expect(await screen.findByText(/Your server didn't accept that/)).toBeOnTheScreen();
    expect(onPick).not.toHaveBeenCalled();
  });

  it('picks nothing when the sheet is dismissed while the OK is being saved', async () => {
    const handlers: (() => boolean | null | undefined)[] = [];
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, callback) => {
      handlers.push(callback as () => boolean);
      return { remove: () => undefined };
    });
    const { onPick, onClose, api } = await renderSheet();
    let release: () => void = () => undefined;
    const give = api.giveConsent;
    api.giveConsent = (id) => new Promise((resolve) => (release = () => resolve(give(id))));
    await fireEvent.press(screen.getByRole('radio', { name: cloud.name }));
    await agree();
    await act(async () => {
      handlers[handlers.length - 1]();
    });
    expect(onClose).toHaveBeenCalled();
    await act(async () => {
      release();
    });
    expect(onPick).not.toHaveBeenCalled();
  });
});
