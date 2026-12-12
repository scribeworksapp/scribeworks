import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ModelInfo } from '../../core/transcribe/ModelStore';
import { LanguageChips } from './LanguageChips';

const whisper = {
  name: 'Whisper small',
  languages: ['en', 'th', 'ja', 'de', 'fr', 'es', 'it', 'pt', 'ru', 'zh'],
};
const parakeet = { name: 'Parakeet', languages: ['en', 'de'] };
const thai = { name: 'GigaSpeech 2 Thai', languages: ['th'] };
type M = Pick<ModelInfo, 'name' | 'languages'>;

describe('LanguageChips', () => {
  it('LanguageChips: tapping a chip calls onToggle with its code', async () => {
    const onToggle = jest.fn();
    await render(
      <LanguageChips codes={['en', 'th']} on={['en']} model={whisper as M} onToggle={onToggle} />,
    );

    await fireEvent.press(screen.getByRole('checkbox', { name: 'Thai' }));

    expect(onToggle).toHaveBeenCalledWith('th');
    expect(screen.getByRole('checkbox', { name: 'English', checked: true })).toBeOnTheScreen();
    expect(screen.getByRole('checkbox', { name: 'Thai', checked: false })).toBeOnTheScreen();
  });

  it('LanguageChips: a language the model does not know is dashed and cannot be pressed', async () => {
    const onToggle = jest.fn();
    await render(
      <LanguageChips codes={['en', 'th']} on={['en']} model={parakeet as M} onToggle={onToggle} />,
    );

    expect(screen.queryByRole('checkbox', { name: 'Thai' })).toBeNull();
    await fireEvent.press(screen.getByText('Thai'));
    expect(onToggle).not.toHaveBeenCalled();
  });

  it('LanguageChips: a one-language model shows one chip that cannot be pressed, also with no codes', async () => {
    const onToggle = jest.fn();
    await render(<LanguageChips codes={[]} on={[]} model={thai as M} onToggle={onToggle} />);

    expect(screen.getByText('Thai · GigaSpeech 2 Thai')).toBeOnTheScreen();
    expect(screen.queryByRole('checkbox')).toBeNull();
    await fireEvent.press(screen.getByText('Thai · GigaSpeech 2 Thai'));
    expect(onToggle).not.toHaveBeenCalled();
  });

  it('LanguageChips: nine codes with two on at the end put those two first', async () => {
    const codes = ['en', 'th', 'ja', 'de', 'fr', 'es', 'it', 'pt', 'ru'];
    await render(
      <LanguageChips codes={codes} on={['pt', 'ru']} model={whisper as M} onToggle={jest.fn()} />,
    );

    const names = screen.getAllByRole('checkbox').map((c) => c.props.accessibilityLabel);
    expect(names.slice(0, 2)).toEqual(['Portuguese', 'Russian']);
    expect(names).toHaveLength(9);
  });

  it('LanguageChips: no codes draws nothing', async () => {
    await render(
      <LanguageChips testID="c" codes={[]} on={[]} model={whisper as M} onToggle={jest.fn()} />,
    );

    expect(screen.queryByTestId('c')).toBeNull();
  });
});
