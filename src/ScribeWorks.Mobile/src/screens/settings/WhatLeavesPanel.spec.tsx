import { render, screen } from '@testing-library/react-native';
import { WhatLeavesPanel } from './WhatLeavesPanel';

describe('WhatLeavesPanel', () => {
  it('WhatLeavesPanel_ListsPhoneAndAppDetails', async () => {
    await render(<WhatLeavesPanel />);

    expect(await screen.findByText('• Phone and app details')).toBeOnTheScreen();
    // The sentence that explains it lives in the sheet only.
    expect(screen.queryByText(/With each transcript/)).toBeNull();
  });
});
