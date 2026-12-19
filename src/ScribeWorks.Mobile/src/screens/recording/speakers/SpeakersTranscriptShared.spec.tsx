import { render, screen } from '@testing-library/react-native';
import type { RecordingSpeakers, SpeakerRow } from '../../../core/speakers/SpeakersApi';
import { golden } from '../../../upload/goldenShape';
import { YouMark } from '../../voice/YouMark';
import { SpeakersTranscript } from './SpeakersTranscript';

const page = golden('speakers/recording-page-speakers-shared-owner.json') as RecordingSpeakers & {
  speakers: { rows: SpeakerRow[] };
};

describe('a colleague’s match in a recording on the owner’s phone', () => {
  it('SpeakersTranscript_WhenAColleagueIsMatched_ShouldShowTheNameAndNoYouMark', async () => {
    const colleague = page.speakers.rows.find((r) => r.unmatch === 'them');
    if (!colleague) throw new Error('no colleague row');
    expect(colleague.name).toBe('Lena Fischer');
    const view: RecordingSpeakers = {
      speakers: page.speakers,
      segments: page.segments,
      audioUrl: page.audioUrl,
    };

    await render(
      <>
        <SpeakersTranscript view={view} playheadMs={0} playingIndex={-1} onSeek={jest.fn()} />
        <YouMark row={colleague} />
      </>,
    );

    expect(screen.getAllByTestId(`speaker-name-${colleague.id}`)[0]).toHaveTextContent(
      'Lena Fischer',
    );
    expect(screen.getByTestId(`speaker-chip-${colleague.id}`)).toHaveTextContent(/Lena/);
    expect(screen.queryByTestId('you-mark')).toBeNull();
  });
});
