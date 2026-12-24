import { render, screen } from '@testing-library/react-native';
import { createFakeServerTranscriptionSettings } from '../../core/transcription/fakeServerTranscriptionSettings';
import { fakeOptions } from '../../core/transcription/fakeTranscriptionApi';
import { ServicesProvider } from '../../services/ServicesProvider';
import { WhatLeavesSheet } from './WhatLeavesSheet';

describe('WhatLeavesSheet', () => {
  it('draws the panel and the AI provider line when open', async () => {
    await render(<WhatLeavesSheet open onClose={() => undefined} />);

    expect(await screen.findByText('\u2022 Transcripts')).toBeOnTheScreen();
    expect(screen.getByText('\u2022 Speech model')).toBeOnTheScreen();
    expect(screen.getByText(/AI provider your admin picked/)).toBeOnTheScreen();
  });

  it('lists the phone and app details and says what goes with each transcript', async () => {
    await render(<WhatLeavesSheet open onClose={() => undefined} />);

    expect(await screen.findByText('\u2022 Phone and app details')).toBeOnTheScreen();
    expect(screen.getByText(/whether your vocabulary was used/)).toBeOnTheScreen();
  });

  it('draws nothing when closed', async () => {
    await render(<WhatLeavesSheet open={false} onClose={() => undefined} />);

    expect(screen.queryByText('To your server')).toBeNull();
  });
});

describe('WhatLeavesSheet while the server transcribes', () => {
  const renderWith = (on: boolean) =>
    render(
      <ServicesProvider
        overrides={{
          serverTranscriptionSettings: createFakeServerTranscriptionSettings({ on }),
          transcriptionOptions: {
            get: () => fakeOptions,
            ready: async () => undefined,
            subscribe: () => () => undefined,
            refresh: async () => undefined,
          },
        }}
      >
        <WhatLeavesSheet open onClose={() => undefined} />
      </ServicesProvider>,
    );

  it('WhatLeavesSheet_ServerOn_LeavesOutThePhoneTranscriptionDetails', async () => {
    await renderWith(true);

    expect(await screen.findByText('\u2022 Audio, to be transcribed')).toBeOnTheScreen();
    expect(screen.queryByText(/With each transcript/)).toBeNull();
    expect(screen.getByText(/AI provider your admin picked/)).toBeOnTheScreen();
  });

  it('WhatLeavesSheet_ServerOff_KeepsTheDetails', async () => {
    await renderWith(false);

    expect(await screen.findByText(/With each transcript/)).toBeOnTheScreen();
  });
});
