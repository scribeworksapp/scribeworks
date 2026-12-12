import { render, screen, within } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { lightColors } from '../../theme';
import { SettingsGroupList } from './SettingsGroupList';

const mockSummaries: Record<string, { text: string; needsAction: boolean }> = {};
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('../../settings/registry', () => {
  const actual = jest.requireActual('../../settings/registry');
  return {
    ...actual,
    settingsGroups: actual.settingsGroups.map((g: { id: string }) => ({
      ...g,
      useSummary: () => mockSummaries[g.id] ?? { text: '', needsAction: false },
    })),
  };
});

describe('SettingsGroupList', () => {
  beforeEach(() => {
    for (const k of Object.keys(mockSummaries)) delete mockSummaries[k];
  });

  it('SettingsListShowsEachGroupWithItsSummary', async () => {
    mockSummaries.languages = { text: 'English, Thai · Whisper small', needsAction: false };
    mockSummaries.connections = { text: '2 agents · 1 webhook', needsAction: false };
    await render(<SettingsGroupList />);

    for (const id of [
      'languages',
      'speakers',
      'cleanup',
      'recording',
      'processing',
      'connections',
    ]) {
      expect(screen.getByTestId(`settings-group-${id}`)).toBeOnTheScreen();
    }
    expect(screen.queryByTestId('settings-group-account')).toBeNull();
    expect(screen.getByText('Languages & transcription')).toBeOnTheScreen();
    expect(screen.getByText('English, Thai · Whisper small')).toBeOnTheScreen();
    expect(screen.getByText('2 agents · 1 webhook')).toBeOnTheScreen();
  });

  it('NeedsActionSummaryIsDrawnInTheDangerColour', async () => {
    mockSummaries.languages = { text: 'No speech model yet', needsAction: true };
    mockSummaries.recording = { text: 'Mic allowed', needsAction: false };
    await render(<SettingsGroupList />);

    const red = StyleSheet.flatten(screen.getByText('No speech model yet').props.style);
    const calm = StyleSheet.flatten(screen.getByText('Mic allowed').props.style);
    expect(red.color).toBe(lightColors.danger);
    expect(calm.color).not.toBe(lightColors.danger);
  });

  it('AboutAndHelpSitsApartFromTheGroups', async () => {
    mockSummaries.about = { text: 'Version 0.0.31 · run setup again', needsAction: false };
    await render(<SettingsGroupList />);

    const about = screen.getByTestId('settings-about-card');
    expect(within(about).getByTestId('settings-group-about')).toBeOnTheScreen();
    expect(within(about).queryByTestId('settings-group-languages')).toBeNull();
    expect(within(about).getByText('Version 0.0.31 · run setup again')).toBeOnTheScreen();
  });
});
