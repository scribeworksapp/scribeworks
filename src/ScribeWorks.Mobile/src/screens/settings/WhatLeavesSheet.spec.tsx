import { render, screen } from '@testing-library/react-native';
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
