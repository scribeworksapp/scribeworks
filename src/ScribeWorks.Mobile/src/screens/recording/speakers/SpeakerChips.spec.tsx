import { fireEvent, render, screen } from '@testing-library/react-native';
import { createFakeSpeakersApi } from '../../../core/speakers/fakeSpeakersApi';
import type { SpeakerRow } from '../../../core/speakers/SpeakersApi';
import { SpeakerChips } from './SpeakerChips';

async function rows(): Promise<SpeakerRow[]> {
  return (await createFakeSpeakersApi().get('server-1')).speakers.rows;
}

describe('SpeakerChips', () => {
  it('Chip_WhenNamed_ShouldShowFirstNameThenShare', async () => {
    const named = (await rows()).find((r) => r.name);
    if (!named) throw new Error('no named speaker');
    await render(
      <SpeakerChips rows={[{ ...named, name: 'Joel Dickson', sharePct: 37 }]} onPick={jest.fn()} />,
    );

    expect(screen.getByTestId(`speaker-chip-${named.id}`)).toHaveTextContent(/^\S*Joel37%$/);
  });

  it('Chip_WhenUnnamed_ShouldShowTheLabelWithNoShare', async () => {
    const all = await rows();
    const unnamed = all.find((r) => !r.name);
    if (!unnamed) throw new Error('no unnamed speaker');
    const onPick = jest.fn();
    await render(<SpeakerChips rows={all} onPick={onPick} />);

    const chip = screen.getByTestId(`speaker-chip-${unnamed.id}`);
    expect(chip).toHaveTextContent(new RegExp(`Speaker ${unnamed.number}$`));
    expect(chip).not.toHaveTextContent(/%/);
    await fireEvent.press(chip);
    expect(onPick).toHaveBeenCalledWith(unnamed.id);
  });

  it('Chips_ShouldKeepTheOrderTheyAreGiven', async () => {
    const all = [...(await rows())].reverse();
    await render(<SpeakerChips rows={all} onPick={jest.fn()} />);

    const ids = screen.getAllByTestId(/^speaker-chip-/).map((c) => c.props.testID);
    expect(ids).toEqual(all.map((r) => `speaker-chip-${r.id}`));
  });

  it('SpeakerChips: tapping a chip jumps to the next turn', async () => {
    const all = await rows();
    const onPick = jest.fn();
    await render(<SpeakerChips rows={all} onPick={onPick} />);

    await fireEvent.press(screen.getByTestId(`speaker-chip-${all[1].id}`));

    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenCalledWith(all[1].id);
  });
});
