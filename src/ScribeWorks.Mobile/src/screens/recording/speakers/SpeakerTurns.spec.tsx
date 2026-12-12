import { render, screen } from '@testing-library/react-native';
import { createFakeSpeakersApi } from '../../../core/speakers/fakeSpeakersApi';
import { lightColors } from '../../../theme';
import { SpeakerTurn } from './SpeakerTurns';
import { buildTurns } from './turns';

describe('SpeakerTurns', () => {
  it('SpeakerTurns: the tinted name starts the first line', async () => {
    const view = await createFakeSpeakersApi().get('server-1');
    const turn = buildTurns(view.segments).find((t) => t.showHeader && t.lines.length > 0);
    if (!turn) throw new Error('no turn with a header');
    const found = view.speakers.rows.find((r) => r.id === turn.speakerId);
    if (!found) throw new Error('no row');
    const row = { ...found, name: 'Mara Okafor', label: 'Mara Okafor', tint: 2 };
    await render(<SpeakerTurn turn={turn} row={row} playingIndex={-1} onSeek={jest.fn()} />);

    const name = screen.getByTestId(`speaker-name-${row.id}`);
    const first = screen.getByTestId(`speaker-line-${turn.lines[0].index}`);
    expect(first).toContainElement(name);
    expect(first).toHaveTextContent(new RegExp(`${row.label} ${turn.lines[0].text}$`));
    expect(screen.getAllByTestId(/^speaker-name-/)).toHaveLength(1);
    expect(name).toHaveStyle({ color: lightColors.speakerTints[row.tint].fg });
  });

  it('SpeakerTurns: a line with a language tag shows it after its text and names it', async () => {
    const view = await createFakeSpeakersApi().get('server-1');
    const turn = buildTurns(view.segments)[0];
    const tagged = {
      ...turn,
      lines: turn.lines.map((l, i) => ({ ...l, languageTag: i === 0 ? 'TH' : null })),
    };
    await render(
      <SpeakerTurn turn={tagged} row={undefined} playingIndex={-1} onSeek={jest.fn()} />,
    );
    expect(screen.getAllByText('TH')).toHaveLength(1);
    const line = screen.getByTestId(`speaker-line-${tagged.lines[0].index}`);
    expect(line.props.accessibilityLabel).toMatch(/, Thai$/);
  });
});
